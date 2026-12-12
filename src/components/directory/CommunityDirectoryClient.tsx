"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
import {
  Compass,
  Globe2,
  MapPin,
  Search,
  ShieldCheck,
  Users,
} from "lucide-react";
import type { ClanRole, Profile } from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";
import { getCountryFlag, normalizeCountryLabel } from "@/lib/geography";
import { CitySelect, CountrySelect } from "@/components/ui/LocationPickers";
import { isDemoAccount } from "@/lib/presentation";
import { getGifterTierBadge } from "@/lib/public-profile";
import { PlayerProfileDrawer } from "@/components/profile/PlayerProfileDrawer";

export type DirectoryProfile = Pick<
  Profile,
  | "id"
  | "username"
  | "display_name"
  | "tiktok_handle"
  | "role"
  | "is_verified"
  | "avatar_url"
  | "state_of_origin"
  | "city"
  | "country"
  | "player_level"
  | "gifter_tier"
  | "follower_count"
> & { is_destiny_helper?: boolean };

export interface DirectoryMemberCard {
  profile: DirectoryProfile;
  communities: { id: string; slug: string; community_name: string }[];
}

export function CommunityDirectoryClient({
  entries,
  affiliates,
}: {
  entries: DirectoryMemberCard[];
  affiliates: { id: string; slug: string; community_name: string }[];
}) {
  const [query, setQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [cityFilter, setCityFilter] = useState<string>("");
  const [communityFilter, setCommunityFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [drawerUserId, setDrawerUserId] = useState<string | null>(null);
  const publicEntries = useMemo(
    () => entries.filter((entry) => !isDemoAccount(entry.profile.username)),
    [entries]
  );

  const countryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of publicEntries) {
      const c = normalizeCountryLabel(e.profile.country);
      if (c !== "Unspecified") {
        map.set(c, (map.get(c) || 0) + 1);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]);
  }, [publicEntries]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return publicEntries.filter((item) => {
      const p = item.profile;
      if (
        countryFilter !== "all" &&
        normalizeCountryLabel(p.country) !== countryFilter
      ) {
        return false;
      }
      if (
        cityFilter &&
        (p.city || "").trim().toLowerCase() !== cityFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        communityFilter !== "all" &&
        !item.communities.some((c) => c.id === communityFilter)
      ) {
        return false;
      }
      if (roleFilter !== "all" && p.role !== roleFilter) {
        return false;
      }
      if (!q) return true;
      return [
        p.display_name,
        p.username,
        p.tiktok_handle,
        p.city,
        p.country,
        p.state_of_origin,
        ...item.communities.map((c) => c.community_name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [publicEntries, countryFilter, cityFilter, communityFilter, roleFilter, query]);

  return (
    <div className="space-y-6">
      <PlayerProfileDrawer
        userId={drawerUserId}
        onClose={() => setDrawerUserId(null)}
      />
      <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Globe2 className="h-3.5 w-3.5" /> Global Clan &amp; Affiliate
            Community Roll
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-white sm:text-3xl">
            Community &amp; Diaspora Member Directory ({publicEntries.length})
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Browse verified TRC Leaders, Affiliates, and Subscribed Community
            Members across Nigeria, the UK, Canada, the US, Europe, and beyond —
            including their State of Origin, current city, and subscribed
            communities.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link href="/feed" className="trc-btn-quiet inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs">
            <span>Activity Feed &amp; Discover</span>
          </Link>
          <Link
            href="/affiliates"
            className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs"
          >
            <Users className="h-4 w-4" />
            <span>Join Affiliate Communities</span>
          </Link>
        </div>
      </section>

      {/* Country / Diaspora Quick Filter Pills */}
      {countryBreakdown.length > 0 && (
        <div className="trc-chip-row">
          <button
            type="button"
            onClick={() => {
              setCountryFilter("all");
              setCityFilter("");
            }}
            className={`shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-bold ${
              countryFilter === "all" ? "trc-gold-btn" : "trc-btn-quiet"
            }`}
          >
            All Countries ({publicEntries.length})
          </button>
          {countryBreakdown.map(([country, count]) => (
            <button
              key={country}
              type="button"
              onClick={() => {
                setCountryFilter(country);
                setCityFilter("");
              }}
              className={`shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-bold ${
                countryFilter === country ? "trc-gold-btn" : "trc-btn-quiet"
              }`}
            >
              {getCountryFlag(country)} {country} ({count})
            </button>
          ))}
        </div>
      )}

      {/* Search + Country/City Pickers + Affiliate Community + Role Filter Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-4 relative">
          <Search className="h-4 w-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, @username, State of Origin..."
            className="trc-field pl-10"
          />
        </div>

        <div className="sm:col-span-2">
          <CountrySelect
            value={countryFilter === "all" ? "" : countryFilter}
            onChange={(nextCountry) => {
              setCountryFilter(nextCountry || "all");
              setCityFilter("");
            }}
            includeAllOption
            allOptionLabel="All Countries"
            className="trc-field font-bold"
            ariaLabel="Filter directory by country"
          />
        </div>

        <div className="sm:col-span-2">
          <CitySelect
            country={countryFilter === "all" ? "" : countryFilter}
            value={cityFilter}
            onChange={setCityFilter}
            placeholder="All Cities"
            className="trc-field font-bold"
            ariaLabel="Filter directory by city"
          />
        </div>

        <div className="sm:col-span-2">
          <select
            value={communityFilter}
            onChange={(e) => setCommunityFilter(e.target.value)}
            className="trc-field font-bold"
          >
            <option value="all">All Affiliate Communities</option>
            {affiliates.map((a) => (
              <option key={a.id} value={a.id}>
                {a.community_name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="trc-field font-bold"
          >
            <option value="all">All Clan Roles</option>
            {(Object.keys(ROLE_META) as ClanRole[]).map((r) => (
              <option key={r} value={r}>
                {ROLE_META[r].label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (() => {
        const selectedAff =
          communityFilter !== "all"
            ? affiliates.find((a) => a.id === communityFilter)
            : null;
        return (
          <EmptyState
            title={
              selectedAff
                ? "Affiliate member roster is private"
                : publicEntries.length === 0
                  ? "No public members yet"
                  : "No matches"
            }
            description={
              selectedAff
                ? "Individual affiliate memberships are only visible to community members and affiliate staff. Open the community hub to join or view public announcements."
                : publicEntries.length === 0
                  ? "Members appear here when they add a city or country. Sample accounts are not listed."
                  : "No community profiles match this filter yet."
            }
            actionLabel={selectedAff ? "Open community hub" : undefined}
            actionHref={selectedAff ? `/affiliates/${selectedAff.slug}` : undefined}
          />
        );
      })() : (
        <section className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6">
          {filtered.map(({ profile: p, communities }) => {
            const gifterBadge = getGifterTierBadge(p.gifter_tier);
            return (
            <div
              key={p.id}
              className="trc-row flex flex-col justify-between gap-3 transition hover:border-amber-400/45"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setDrawerUserId(p.id)}
                    className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <div className="h-12 w-12 shrink-0 rounded-2xl overflow-hidden border border-amber-400/45 bg-zinc-900 flex items-center justify-center text-xs font-black text-amber-300">
                      {p.avatar_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.avatar_url}
                          alt={p.display_name}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        p.display_name.slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm text-white truncate flex items-center gap-1">
                        <span className="truncate">{p.display_name}</span>
                        {p.is_verified && (
                          <ShieldCheck className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        @{p.username}{" "}
                        {p.tiktok_handle ? `· ${p.tiktok_handle}` : ""}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-1.5 py-0 text-[9px] font-bold text-indigo-200">
                          Lv.{p.player_level ?? 0}
                        </span>
                        {gifterBadge.tier > 0 && (
                          <span className={`rounded-full border px-1.5 py-0 text-[9px] font-bold ${gifterBadge.badgeClass}`}>
                            {gifterBadge.label}
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-400">
                          {(p.follower_count ?? 0).toLocaleString()} followers
                        </span>
                      </div>
                    </div>
                  </button>

                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                      ROLE_META[p.role].badgeClass
                    }`}
                  >
                    {ROLE_META[p.role].shortBadge}
                  </span>
                </div>

                <div className="mt-3 space-y-1 text-[11px] text-zinc-300">
                  {(p.city || p.country) && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="h-3 w-3 text-amber-400 shrink-0" />
                      <span className="truncate">
                        {getCountryFlag(p.country)}{" "}
                        <strong>
                          {[p.city, p.country].filter(Boolean).join(", ")}
                        </strong>
                      </span>
                    </div>
                  )}
                  {p.state_of_origin && (
                    <div className="flex items-center gap-1.5 text-zinc-400">
                      <Compass className="h-3 w-3 text-emerald-400 shrink-0" />
                      <span className="truncate">
                        Origin: <strong>{p.state_of_origin}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {communities.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1">
                    {communities.map((c) => (
                      <span
                        key={c.id}
                        className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2 py-0.5 text-[10px] font-bold text-indigo-200"
                      >
                        {c.community_name}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[11px] text-amber-300 font-bold">
                <button
                  type="button"
                  onClick={() => setDrawerUserId(p.id)}
                  className="hover:underline cursor-pointer"
                >
                  Quick card
                </button>
                <Link href={`/profile/${p.username}`} className="hover:underline">
                  Full profile →
                </Link>
              </div>
            </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
