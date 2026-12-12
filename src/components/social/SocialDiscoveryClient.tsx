"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Compass,
  Flame,
  Gift,
  Loader2,
  Search,
  Star,
  Swords,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { PlayerAvatarBadge } from "@/components/profile/PlayerAvatarBadge";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";
import {
  ActivityFeedList,
  type PublicActivityFeedItem,
} from "@/components/social/ActivityFeedList";
import { followTargetForProfileRole } from "@/lib/follows/rules";
import type { ClanRole } from "@/types/database";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";

type HubTab = "following_feed" | "discover" | "favourites";
type DiscoveryFilter = "trending" | "chase" | "levels" | "gifters" | "active";

interface DiscoveryPlayer {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  role: ClanRole;
  is_verified: boolean;
  bio: string | null;
  city: string | null;
  country: string | null;
  profession?: string | null;
  interests?: string[];
  player_level?: number;
  gifter_tier?: number;
  follower_count?: number;
  chaseStats?: { rating: number; wins: number } | null;
  isFollowing: boolean;
  isFavourite: boolean;
}

interface FavouriteRow {
  favourite_user_id: string;
  created_at: string;
  profile: DiscoveryPlayer;
}

export function SocialDiscoveryClient({
  signedIn,
  initialFeed,
}: {
  signedIn: boolean;
  initialFeed: PublicActivityFeedItem[];
}) {
  const [tab, setTab] = useState<HubTab>(signedIn ? "following_feed" : "discover");
  const [discoveryFilter, setDiscoveryFilter] = useState<DiscoveryFilter>("trending");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [feedScope, setFeedScope] = useState<"following" | "global">(
    signedIn ? "following" : "global",
  );
  const [feedItems, setFeedItems] = useState<PublicActivityFeedItem[]>(initialFeed);
  const [discoverItems, setDiscoverItems] = useState<DiscoveryPlayer[]>([]);
  const [favourites, setFavourites] = useState<FavouriteRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (tab !== "following_feed") return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/activity/feed?scope=${feedScope}&limit=30`)
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || "Could not load activity feed.");
        if (!cancelled && Array.isArray(json.items)) setFeedItems(json.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load feed.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, feedScope]);

  useEffect(() => {
    if (tab !== "discover") return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(
      `/api/discovery?tab=${discoveryFilter}&q=${encodeURIComponent(debouncedQuery)}&limit=24`,
    )
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || "Could not load players.");
        if (!cancelled && Array.isArray(json.items)) setDiscoverItems(json.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load players.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, discoveryFilter, debouncedQuery]);

  useEffect(() => {
    if (tab !== "favourites" || !signedIn) return;
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch("/api/favourites")
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(json.error || "Could not load favourites.");
        if (!cancelled && Array.isArray(json.items)) setFavourites(json.items);
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Could not load favourites.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, signedIn]);

  async function toggleFollow(player: DiscoveryPlayer) {
    if (!signedIn) return;
    const target = followTargetForProfileRole(player.role, player.id);
    if (!target || target.targetType === "platform") return;
    const method = player.isFollowing ? "DELETE" : "POST";
    const res = await fetch("/api/follows", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(target),
    });
    if (!res.ok) return;
    setDiscoverItems((prev) =>
      prev.map((p) =>
        p.id === player.id
          ? {
              ...p,
              isFollowing: !p.isFollowing,
              follower_count: Math.max(
                0,
                (p.follower_count ?? 0) + (p.isFollowing ? -1 : 1),
              ),
            }
          : p,
      ),
    );
  }

  async function toggleFavourite(playerId: string, currentlyFav: boolean) {
    if (!signedIn) return;
    const res = await fetch("/api/favourites", {
      method: currentlyFav ? "DELETE" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ favouriteUserId: playerId }),
    });
    if (!res.ok) return;
    setDiscoverItems((prev) =>
      prev.map((p) =>
        p.id === playerId ? { ...p, isFavourite: !currentlyFav } : p,
      ),
    );
    if (currentlyFav) {
      setFavourites((prev) => prev.filter((f) => f.favourite_user_id !== playerId));
    }
  }

  return (
    <div className="space-y-5">
      <PlayerProfileDrawer
        userId={selectedUserId}
        onClose={() => setSelectedUserId(null)}
      />

      {/* Top Hub Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("following_feed")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
              tab === "following_feed"
                ? "trc-btn-primary"
                : "trc-btn-quiet"
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Activity Feed</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("discover")}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
              tab === "discover" ? "trc-btn-primary" : "trc-btn-quiet"
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>Discover Players</span>
          </button>
          {signedIn ? (
            <button
              type="button"
              onClick={() => setTab("favourites")}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer ${
                tab === "favourites" ? "trc-btn-primary" : "trc-btn-quiet"
              }`}
            >
              <Star className="h-3.5 w-3.5" />
              <span>Private Favourites</span>
            </button>
          ) : null}
        </div>

        <Link href="/directory" className="trc-btn-quiet text-xs gap-1.5">
          <Users className="h-3.5 w-3.5" />
          <span>Full Directory</span>
        </Link>
      </div>

      {loadError ? <StatusBanner tone="error" message={loadError} /> : null}

      {/* TAB: ACTIVITY FEED */}
      {tab === "following_feed" && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            {signedIn ? (
              <button
                type="button"
                onClick={() => setFeedScope("following")}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  feedScope === "following"
                    ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                    : "border border-[var(--trc-border)] opacity-80"
                }`}
              >
                Following
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setFeedScope("global")}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                feedScope === "global"
                  ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                  : "border border-[var(--trc-border)] opacity-80"
              }`}
            >
              All Public Activity
            </button>
          </div>

          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : (
            <ActivityFeedList
              items={feedItems}
              onOpenProfile={(uid) => setSelectedUserId(uid)}
            />
          )}
        </div>
      )}

      {/* TAB: DISCOVER PLAYERS */}
      {tab === "discover" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "trending", label: "Top Followed", icon: Users },
                  { id: "chase", label: "Chase Contenders", icon: Swords },
                  { id: "levels", label: "Highest Level", icon: Trophy },
                  { id: "gifters", label: "Top Gifters", icon: Gift },
                  { id: "active", label: "Recently Active", icon: Flame },
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setDiscoveryFilter(f.id)}
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                      discoveryFilter === f.id
                        ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                        : "border border-[var(--trc-border)] opacity-80"
                    }`}
                  >
                    <Icon className="h-3 w-3" />
                    <span>{f.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 opacity-60" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, interest, city..."
                className="trc-field pl-8 text-xs"
              />
            </div>
          </div>

          {loading ? (
            <LoadingSkeleton rows={5} />
          ) : discoverItems.length === 0 ? (
            <div className="trc-card rounded-3xl p-6 text-center text-xs opacity-75">
              No discoverable players matched your filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {discoverItems.map((player) => (
                <div
                  key={player.id}
                  className="trc-card rounded-2xl p-4 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <PlayerAvatarBadge
                      userId={player.id}
                      username={player.username}
                      displayName={player.display_name}
                      avatarUrl={player.avatar_url}
                      playerLevel={player.player_level}
                      gifterTier={player.gifter_tier}
                      isVerified={player.is_verified}
                      onOpenProfile={(uid) => setSelectedUserId(uid)}
                    />
                    {player.bio ? (
                      <p className="text-xs opacity-80 line-clamp-2">{player.bio}</p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] opacity-75">
                      <span>{(player.follower_count ?? 0).toLocaleString()} followers</span>
                      {player.chaseStats ? (
                        <span className="text-amber-300 font-semibold">
                          · Chase {Math.round(player.chaseStats.rating)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {signedIn ? (
                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--trc-border)]">
                      {player.role !== "mumcy_imisi" ? (
                        <button
                          type="button"
                          onClick={() => toggleFollow(player)}
                          className="trc-btn-primary flex-1 inline-flex items-center justify-center gap-1 py-1.5 text-xs cursor-pointer"
                        >
                          {player.isFollowing ? (
                            <UserCheck className="h-3.5 w-3.5" />
                          ) : (
                            <UserPlus className="h-3.5 w-3.5" />
                          )}
                          <span>{player.isFollowing ? "Following" : "Follow"}</span>
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => toggleFavourite(player.id, player.isFavourite)}
                        className="trc-btn-quiet inline-flex items-center justify-center gap-1 px-3 py-1.5 text-xs cursor-pointer"
                        title="Private favourite"
                        aria-label={
                          player.isFavourite
                            ? `Remove ${player.display_name} from favourites`
                            : `Add ${player.display_name} to favourites`
                        }
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            player.isFavourite ? "fill-amber-400 text-amber-400" : ""
                          }`}
                        />
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PRIVATE FAVOURITES */}
      {tab === "favourites" && signedIn && (
        <div className="space-y-3">
          <p className="text-xs opacity-75">
            Favourites are strictly private shortcuts for your account — they are never shown publicly or counted as followers.
          </p>
          {loading ? (
            <LoadingSkeleton rows={4} />
          ) : favourites.length === 0 ? (
            <div className="trc-card rounded-3xl p-6 text-center text-xs opacity-75">
              You haven&apos;t added any private favourites yet. Open any player card to add them!
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {favourites.map((fav) => (
                <div
                  key={fav.favourite_user_id}
                  className="trc-card rounded-2xl p-4 flex items-center justify-between gap-2"
                >
                  <PlayerAvatarBadge
                    userId={fav.profile.id}
                    username={fav.profile.username}
                    displayName={fav.profile.display_name}
                    avatarUrl={fav.profile.avatar_url}
                    playerLevel={fav.profile.player_level}
                    gifterTier={fav.profile.gifter_tier}
                    isVerified={fav.profile.is_verified}
                    onOpenProfile={(uid) => setSelectedUserId(uid)}
                  />
                  <button
                    type="button"
                    onClick={() => toggleFavourite(fav.favourite_user_id, true)}
                    className="trc-btn-quiet px-2.5 py-1.5 text-[11px] shrink-0 cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
