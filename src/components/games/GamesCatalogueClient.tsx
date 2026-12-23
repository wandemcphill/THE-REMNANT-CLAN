"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Gamepad2,
  Keyboard,
  Lock,
  Search,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import { GameArtworkPlate } from "@/components/games/GameArtworkPlate";
import {
  ACCENT_STYLES,
  TRC_GAMES_CATALOG,
  type GameCategory,
  type TrcGameCatalogItem,
} from "@/lib/products/catalog";
import { EmptyState } from "@/components/ui/StatePrimitives";

type FilterId = "all" | GameCategory | "guest" | "account";

const FILTERS: ReadonlyArray<{ id: FilterId; label: string }> = [
  { id: "all", label: "All 9 Games" },
  { id: "board-card", label: "Board & Card" },
  { id: "arcade-sport", label: "Arcade & Sport" },
  { id: "3d-world", label: "3D & Worlds" },
  { id: "guest", label: "Guest Playable" },
  { id: "account", label: "TRC Sign-In" },
];

export function GamesCatalogueClient({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TRC_GAMES_CATALOG.filter((game) => {
      if (filter === "guest" && !game.guestPlayable) return false;
      if (filter === "account" && !game.requiresSignIn) return false;
      if (
        (filter === "board-card" ||
          filter === "arcade-sport" ||
          filter === "3d-world") &&
        game.category !== filter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        game.title.toLowerCase().includes(q) ||
        game.subtitle.toLowerCase().includes(q) ||
        game.description.toLowerCase().includes(q) ||
        game.modes.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [filter, query]);

  return (
    <div className="space-y-8">
      {/* Games Hub Hero */}
      <section className="trc-hero-mesh relative overflow-hidden rounded-3xl border border-[#2E6BFF]/40 p-6 sm:p-9">
        <div className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[#2E6BFF]/25 blur-3xl" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E6BFF]/45 bg-[#2E6BFF]/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[#99BDFF]">
              <Gamepad2 className="h-3.5 w-3.5" /> TRC Games Hub
            </span>
            <h1 className="font-display text-3xl sm:text-5xl font-black tracking-tight text-white leading-[1.06]">
              9 Playable Games.{" "}
              <span className="text-[#5C8EFF]">Zero Fillers.</span>
            </h1>
            <p className="text-sm sm:text-base text-[#C9D6EE] leading-relaxed">
              Explore the TRC games catalogue — from Ludo 3D, WHOT Arena, and Lagos Property Tycoon to
              Scrabble, Checkers, Penalty Clash, TRC Boxing Championship, TRC Danfo, and JAPA.
              Quiz competitions and quiz games have their own dedicated destination.
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5 shrink-0">
            <Link
              href="/games/private-requests"
              className="trc-btn-quiet text-xs"
            >
              <Users className="h-3.5 w-3.5 text-[#F5C542]" />
              <span>Private room requests</span>
            </Link>
            <Link
              href="/ludo/computer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2E6BFF] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_12px_26px_-10px_rgba(46,107,255,0.85)] hover:brightness-110 transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Instant Guest Play: Ludo AI</span>
            </Link>
            <Link
              href="/leaderboards"
              className="trc-btn-quiet text-xs"
            >
              <Trophy className="h-3.5 w-3.5 text-[#F5C542]" />
              <span>Rankings</span>
            </Link>
          </div>
        </div>

        {/* Search + Filter Controls */}
        <div className="relative z-10 mt-6 pt-5 border-t border-white/10 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div
            role="tablist"
            aria-label="Filter TRC Games"
            className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 no-scrollbar"
          >
            {FILTERS.map((item) => {
              const active = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(item.id)}
                  className={`min-h-9 shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? "bg-[#2E6BFF] text-white shadow-sm"
                      : "border border-white/12 bg-[#081026]/85 text-[#C9D6EE] hover:border-white/30 hover:text-white"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72 shrink-0">
            <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#93A7CC]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search games or modes…"
              aria-label="Search TRC games"
              className="trc-field !min-h-10 pl-10 py-2 text-xs"
            />
          </div>
        </div>
      </section>

      {/* Complete Game Grid */}
      {filteredGames.length === 0 ? (
        <EmptyState
          eyebrow="Games Catalogue"
          title={`No games match "${query}"`}
          description="Clear your search or switch back to All 9 Games to explore the complete TRC catalogue."
          actionLabel="Show All 9 Games"
          onAction={() => {
            setFilter("all");
            setQuery("");
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredGames.map((game) => (
            <GameCard
              key={game.id}
              game={game}
              isAuthenticated={isAuthenticated}
            />
          ))}
        </div>
      )}

      {/* Looking for Quiz & Trivia Competitions Cross-Link */}
      <section className="rounded-3xl border border-[#FF5A36]/30 bg-gradient-to-r from-[#1E1328] via-[#111834] to-[#080F24] p-6 sm:p-7 flex flex-col md:flex-row items-start md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
            Looking for Trivia, CHASE or Live Quizzes?
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-black text-white">
            Quiz Competitions Have Their Own Dedicated Destination
          </h2>
          <p className="text-xs sm:text-sm text-[#C9D6EE]">
            Visit <strong className="text-white">/quizzes</strong> for free 18-field solo
            practice and LIVE companion rounds, <strong className="text-white">/chase</strong>{" "}
            for 2P–4P CHASE Trivia Pursuit, or <strong className="text-white">/arena</strong>{" "}
            for 1v1 Naija Quiz Arena matchmaking and broadcast rooms.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <Link
            href="/quizzes"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
          >
            <span>Go to Quiz Hub</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link href="/chase" className="trc-btn-quiet text-xs">
            Open CHASE
          </Link>
          <Link href="/arena" className="trc-btn-quiet text-xs">
            Quiz Arena
          </Link>
        </div>
      </section>
    </div>
  );
}

function GameCard({
  game,
  isAuthenticated,
}: {
  game: TrcGameCatalogItem;
  isAuthenticated: boolean;
}) {
  const style = ACCENT_STYLES[game.accent];
  const needsLoginToEnter =
    !isAuthenticated &&
    (game.id === "danfo" ||
      game.id === "japa" ||
      game.id === "penalty-clash" ||
      game.id === "boxing");

  return (
    <article className="trc-product-card flex flex-col overflow-hidden rounded-3xl">
      <div className="relative">
        <GameArtworkPlate gameId={game.id} />
        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-1.5">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${style.badge}`}
          >
            {game.categoryLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/65 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
            <Users className="h-3 w-3 text-[#6BA0FF]" />
            {game.players}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
        <div className="space-y-3">
          <div>
            <h2 className="font-display text-xl font-black text-white">
              {game.title}
            </h2>
            <p className="text-xs font-semibold text-[#93A7CC]">{game.subtitle}</p>
          </div>

          <p className="text-xs sm:text-sm leading-relaxed text-[#D5E0F5]">
            {game.description}
          </p>

          {/* Supported Modes */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-wider text-[#93A7CC] mb-1.5">
              Supported Modes
            </p>
            <div className="flex flex-wrap gap-1.5">
              {game.modes.map((mode) => (
                <span
                  key={mode}
                  className="rounded-lg border border-white/10 bg-[#070E24] px-2 py-0.5 text-[11px] font-semibold text-[#D5E0F5]"
                >
                  {mode}
                </span>
              ))}
            </div>
          </div>

          {/* Explicit JAPA 18+ & Desktop Input Notice (Preserved Restrictions) */}
          {game.adultOnly18Plus || game.desktopKeyboardOnly ? (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/10 p-3 space-y-1">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                18+ Age Gate &amp; Desktop Keyboard Required
              </p>
              <p className="text-[11px] leading-relaxed text-amber-100/90">
                Requires TRC sign-in, locked 18+ date-of-birth attestation, WebGL 2, and a
                keyboard (WASD + E). Touch controls are not available yet.
              </p>
            </div>
          ) : null}

          {/* Platform & Economy Transparency */}
          <div className="space-y-1 text-[11px] text-[#93A7CC]">
            <p className="flex items-center gap-1.5">
              {game.desktopKeyboardOnly ? (
                <Keyboard className="h-3.5 w-3.5 shrink-0 text-[#C4B5FD]" />
              ) : (
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#6BA0FF]" />
              )}
              <span>{game.accessLabel}</span>
            </p>
            <p>{game.economyNote}</p>
          </div>
        </div>

        {/* Actions */}
        <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
          <Link
            href={game.href}
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2E6BFF] px-4 py-2 text-xs font-extrabold text-white hover:brightness-110 transition"
          >
            <span>
              {needsLoginToEnter ? `Sign in & ${game.ctaLabel}` : game.ctaLabel}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>

          {game.secondaryHref && game.secondaryLabel ? (
            <Link
              href={game.secondaryHref}
              className="trc-btn-quiet !min-h-10 px-3 text-xs"
            >
              {game.secondaryLabel}
            </Link>
          ) : null}
        </div>
      </div>
    </article>
  );
}
