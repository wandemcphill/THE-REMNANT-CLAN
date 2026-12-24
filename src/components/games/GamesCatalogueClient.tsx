"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Gamepad2,
  Keyboard,
  LockKeyhole,
  Monitor,
  Search,
  Sparkles,
  Trophy,
  Users,
  UserRoundCheck,
} from "lucide-react";
import { GameArtworkPlate } from "@/components/games/GameArtworkPlate";
import {
  ACCENT_STYLES,
  TRC_GAMES_CATALOG,
  type GameCategory,
  type TrcGameCatalogItem,
} from "@/lib/products/catalog";
import { EmptyState } from "@/components/ui/StatePrimitives";

type CategoryFilter = "all" | GameCategory;
type AccessFilter = "any" | "guest" | "sign-in" | "adult" | "keyboard";

const CATEGORY_FILTERS: ReadonlyArray<{
  id: CategoryFilter;
  label: string;
}> = [
  { id: "all", label: "All games" },
  { id: "board-card", label: "Board & card" },
  { id: "arcade-sport", label: "Sports & arcade" },
  { id: "3d-world", label: "3D worlds" },
];

const ACCESS_FILTERS: ReadonlyArray<{
  value: AccessFilter;
  label: string;
}> = [
  { value: "any", label: "Any access" },
  { value: "guest", label: "Guest play available" },
  { value: "sign-in", label: "TRC sign-in required" },
  { value: "adult", label: "18+ only" },
  { value: "keyboard", label: "Desktop keyboard required" },
];

const CATEGORY_DESCRIPTIONS: Record<CategoryFilter, string> = {
  all: "Browse every game, or narrow the list by the kind of experience you want.",
  "board-card": "Classic tabletop and card games, with solo practice and multiplayer rooms.",
  "arcade-sport": "Fast-paced sports and competitive arcade experiences.",
  "3d-world": "Explore connected 3D environments and career-style simulations.",
};

function matchesAccessFilter(
  game: TrcGameCatalogItem,
  filter: AccessFilter
): boolean {
  switch (filter) {
    case "guest":
      return game.guestPlayable;
    case "sign-in":
      return game.requiresSignIn;
    case "adult":
      return Boolean(game.adultOnly18Plus);
    case "keyboard":
      return Boolean(game.desktopKeyboardOnly);
    default:
      return true;
  }
}

export function GamesCatalogueClient({
  isAuthenticated,
}: {
  isAuthenticated: boolean;
}) {
  const [category, setCategory] = useState<CategoryFilter>("all");
  const [access, setAccess] = useState<AccessFilter>("any");
  const [query, setQuery] = useState("");

  const filteredGames = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const matching = TRC_GAMES_CATALOG.filter((game) => {
      if (category !== "all" && game.category !== category) return false;
      if (!matchesAccessFilter(game, access)) return false;
      if (!search) return true;

      return (
        game.title.toLocaleLowerCase().includes(search) ||
        game.subtitle.toLocaleLowerCase().includes(search) ||
        game.description.toLocaleLowerCase().includes(search) ||
        game.modes.some((mode) => mode.toLocaleLowerCase().includes(search))
      );
    });

    // Guests see experiences they can try immediately before sign-in-only titles.
    if (!isAuthenticated) {
      matching.sort(
        (left, right) =>
          Number(right.guestPlayable) - Number(left.guestPlayable)
      );
    }

    return matching;
  }, [access, category, isAuthenticated, query]);

  const categoryCounts = useMemo(
    () => ({
      all: TRC_GAMES_CATALOG.length,
      "board-card": TRC_GAMES_CATALOG.filter(
        (game) => game.category === "board-card"
      ).length,
      "arcade-sport": TRC_GAMES_CATALOG.filter(
        (game) => game.category === "arcade-sport"
      ).length,
      "3d-world": TRC_GAMES_CATALOG.filter(
        (game) => game.category === "3d-world"
      ).length,
    }),
    []
  );

  function clearFilters() {
    setCategory("all");
    setAccess("any");
    setQuery("");
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="trc-hero-mesh relative overflow-hidden rounded-3xl border border-[#2E6BFF]/40 p-5 sm:p-8">
        <div className="pointer-events-none absolute -top-20 -right-16 h-64 w-64 rounded-full bg-[#2E6BFF]/25 blur-3xl" />
        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2E6BFF]/45 bg-[#2E6BFF]/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[#99BDFF]">
              <Gamepad2 className="h-3.5 w-3.5" /> TRC Play
            </span>
            <h1 className="font-display text-3xl font-black leading-[1.06] tracking-tight text-white sm:text-5xl">
              Pick a game.
              <span className="block text-[#5C8EFF]">Start playing.</span>
            </h1>
            <p className="text-sm leading-relaxed text-[#C9D6EE] sm:text-base">
              {TRC_GAMES_CATALOG.length} games across three categories. Start with a free
              practice option or find the experience you want. Each game clearly shows
              whether it needs an account, an age check or a keyboard.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold text-[#C9D6EE]">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2CEAA3]/30 bg-[#2CEAA3]/10 px-2.5 py-1 text-[#A7F3D0]">
                <UserRoundCheck className="h-3.5 w-3.5" />
                {TRC_GAMES_CATALOG.filter((game) => game.guestPlayable).length} games with guest play
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <LockKeyhole className="h-3.5 w-3.5 text-[#99BDFF]" />
                Sign-in requirements shown
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-2.5 py-1">
                <Keyboard className="h-3.5 w-3.5 text-[#C4B5FD]" />
                Device requirements shown
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Link
              href="/ludo/computer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#2E6BFF] px-4 py-2.5 text-xs font-extrabold text-white shadow-[0_12px_26px_-10px_rgba(46,107,255,0.85)] transition hover:brightness-110"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Try Ludo free
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link href="/games/private-requests" className="trc-btn-quiet text-xs">
              <Users className="h-3.5 w-3.5 text-[#F5C542]" />
              Private rooms
            </Link>
            <Link href="/leaderboards" className="trc-btn-quiet text-xs">
              <Trophy className="h-3.5 w-3.5 text-[#F5C542]" />
              Rankings
            </Link>
          </div>
        </div>
      </section>

      <section
        aria-label="Browse games"
        className="rounded-2xl border border-white/10 bg-[#0C152E]/85 p-4 sm:p-5"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-black text-white">Find your game</h2>
              <p className="mt-1 text-xs text-[#93A7CC]">
                {CATEGORY_DESCRIPTIONS[category]}
              </p>
            </div>
            <p
              className="text-xs font-bold text-[#C9D6EE]"
              aria-live="polite"
              aria-atomic="true"
            >
              Showing {filteredGames.length} of {TRC_GAMES_CATALOG.length}
            </p>
          </div>

          <div
            aria-label="Game categories"
            className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar"
          >
            {CATEGORY_FILTERS.map((item) => {
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(item.id)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${
                    active
                      ? "bg-[#2E6BFF] text-white shadow-sm"
                      : "border border-white/12 bg-[#081026]/85 text-[#C9D6EE] hover:border-white/30 hover:text-white"
                  }`}
                >
                  {item.label}
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] tabular-nums ${
                      active ? "bg-white/15 text-white" : "bg-white/8 text-[#93A7CC]"
                    }`}
                  >
                    {categoryCounts[item.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_15rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#93A7CC]" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search a game, mode or activity…"
                aria-label="Search TRC games"
                className="trc-field !min-h-11 pl-10 py-2.5 text-xs"
              />
            </div>
            <label className="flex min-h-11 items-center gap-2 rounded-xl border border-white/12 bg-[#081026]/85 px-3">
              <span className="shrink-0 text-[11px] font-bold text-[#93A7CC]">Access</span>
              <select
                value={access}
                onChange={(event) => setAccess(event.target.value as AccessFilter)}
                aria-label="Filter by access"
                className="min-w-0 flex-1 bg-transparent text-xs font-bold text-white outline-none"
              >
                {ACCESS_FILTERS.map((item) => (
                  <option key={item.value} value={item.value} className="bg-[#0C152E] text-white">
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      </section>

      {filteredGames.length === 0 ? (
        <EmptyState
          eyebrow="Games Hub"
          title="No games found"
          description="Try another search or clear the filters to see the complete TRC games catalogue."
          actionLabel="Clear search and filters"
          onAction={clearFilters}
        />
      ) : (
        <section aria-label="TRC games catalogue" className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredGames.map((game) => (
              <GameCard
                key={game.id}
                game={game}
                isAuthenticated={isAuthenticated}
              />
            ))}
          </div>
        </section>
      )}

      <section className="rounded-3xl border border-[#FF5A36]/30 bg-gradient-to-r from-[#1E1328] via-[#111834] to-[#080F24] p-5 sm:p-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl space-y-1.5">
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#FF8568]">
              Looking for trivia?
            </p>
            <h2 className="font-display text-xl font-black text-white sm:text-2xl">
              Quiz competitions have their own hub
            </h2>
            <p className="text-xs text-[#C9D6EE] sm:text-sm">
              Find solo practice, CHASE, Naija Quiz Arena and LIVE companion rounds together
              instead of searching through the main games catalogue.
            </p>
          </div>
          <Link
            href="/quizzes"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-xs font-extrabold text-white transition hover:brightness-110"
          >
            Open Quiz Hub
            <ArrowRight className="h-3.5 w-3.5" />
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
  const requiresSignIn = !isAuthenticated && game.requiresSignIn;
  const actionLabel = requiresSignIn
    ? game.adultOnly18Plus
      ? "Sign in & verify age"
      : `Sign in to ${game.ctaLabel.replace(/^(Play|Enter|Open|Drive)\s+/i, "play ")}`
    : game.ctaLabel;

  return (
    <article className="trc-product-card flex flex-col overflow-hidden rounded-3xl">
      <div className="relative">
        <GameArtworkPlate gameId={game.id} compact />
        <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start justify-between gap-2">
          <span
            className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider backdrop-blur-md ${style.badge}`}
          >
            {game.categoryLabel}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur-md">
            <Users className="h-3 w-3 text-[#6BA0FF]" />
            {game.players}
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
        <div className="space-y-2">
          <div>
            <h2 className="font-display text-lg font-black text-white sm:text-xl">
              {game.title}
            </h2>
            <p className="text-xs font-semibold text-[#93A7CC]">{game.subtitle}</p>
          </div>
          <p className="line-clamp-3 text-xs leading-relaxed text-[#D5E0F5] sm:text-sm">
            {game.description}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" aria-label={`${game.title} access and device requirements`}>
          {game.guestPlayable ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#2CEAA3]/30 bg-[#2CEAA3]/10 px-2.5 py-1 text-[10px] font-extrabold text-[#A7F3D0]">
              <UserRoundCheck className="h-3 w-3" />
              Guest play
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#6BA0FF]/30 bg-[#2E6BFF]/10 px-2.5 py-1 text-[10px] font-extrabold text-[#BFD3FF]">
              <LockKeyhole className="h-3 w-3" />
              Sign-in required
            </span>
          )}
          {game.adultOnly18Plus ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[10px] font-extrabold text-amber-200">
              <AlertTriangle className="h-3 w-3" />
              18+ only
            </span>
          ) : null}
          {game.desktopKeyboardOnly ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/40 bg-violet-500/10 px-2.5 py-1 text-[10px] font-extrabold text-violet-200">
              <Keyboard className="h-3 w-3" />
              Desktop keyboard
            </span>
          ) : null}
        </div>

        <details className="group rounded-xl border border-white/10 bg-[#070E24]/75">
          <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11px] font-extrabold text-[#C9D6EE] transition hover:text-white">
            <span>Modes & requirements</span>
            <span className="text-sm text-[#93A7CC] transition group-open:rotate-45">+</span>
          </summary>
          <div className="space-y-3 border-t border-white/10 px-3 py-3">
            <div>
              <p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-[#93A7CC]">
                Modes
              </p>
              <div className="flex flex-wrap gap-1.5">
                {game.modes.map((mode) => (
                  <span
                    key={mode}
                    className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-semibold text-[#D5E0F5]"
                  >
                    {mode}
                  </span>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[10px] font-black uppercase tracking-wider text-[#93A7CC]">
                Device & access
              </p>
              <ul className="space-y-1 text-[11px] leading-relaxed text-[#C9D6EE]">
                {game.platformNotes.map((note) => (
                  <li key={note} className="flex items-start gap-2">
                    <Monitor className="mt-0.5 h-3 w-3 shrink-0 text-[#99BDFF]" />
                    <span>{note}</span>
                  </li>
                ))}
                <li className="flex items-start gap-2">
                  <LockKeyhole className="mt-0.5 h-3 w-3 shrink-0 text-[#99BDFF]" />
                  <span>{game.accessLabel}</span>
                </li>
              </ul>
            </div>
            <p className="border-t border-white/10 pt-2 text-[11px] leading-relaxed text-[#93A7CC]">
              {game.economyNote}
            </p>
          </div>
        </details>

        <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
          <Link
            href={game.href}
            className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2E6BFF] px-3 py-2 text-xs font-extrabold text-white transition hover:brightness-110"
          >
            <span>{actionLabel}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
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
