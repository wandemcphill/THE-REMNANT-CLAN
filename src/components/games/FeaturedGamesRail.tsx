import Link from "next/link";
import { ArrowRight, Keyboard, ShieldAlert } from "lucide-react";
import { GameArtworkPlate } from "@/components/games/GameArtworkPlate";
import type { TrcGameCatalogItem } from "@/lib/products/catalog";

export type FeaturedGamesRailItem = Pick<
  TrcGameCatalogItem,
  | "id"
  | "title"
  | "subtitle"
  | "href"
  | "categoryLabel"
  | "players"
  | "description"
  | "highlights"
  | "adultOnly18Plus"
  | "desktopKeyboardOnly"
>;

const FEATURED_POSTER_COPY: Record<string, { eyebrow: string; tagline: string }> = {
  boxing: {
    eyebrow: "Fight night · Main event",
    tagline: "Power shots. Championship nights.",
  },
  japa: {
    eyebrow: "18+ connected life sim",
    tagline: "Lagos to London. Your life, your move.",
  },
  danfo: {
    eyebrow: "Lagos driver career",
    tagline: "Own the road. Build your fleet.",
  },
  whot: {
    eyebrow: "The Nigerian card lounge",
    tagline: "Match the card. Control the table.",
  },
  "property-tycoon": {
    eyebrow: "Lagos property empire",
    tagline: "Buy big. Build your city.",
  },
  checkers: {
    eyebrow: "Classic strategy · New arena",
    tagline: "Read the board. Take the crown.",
  },
};

export function FeaturedGamesRail({
  games,
}: {
  games: readonly FeaturedGamesRailItem[];
}) {
  if (games.length === 0) return null;

  return (
    <section className="space-y-5" aria-labelledby="featured-games-heading">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#6BA0FF]">
            TRC Originals
          </p>
          <h2
            id="featured-games-heading"
            className="mt-1 font-display text-2xl font-black text-white sm:text-3xl"
          >
            Step into the games
          </h2>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--trc-ink-muted)]">
            Choose your next challenge. Every cover is ready instantly, so you can browse the lineup without waiting for a preview to load.
          </p>
        </div>
        <Link
          href="/games"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 self-start rounded-xl border border-[#2E6BFF]/40 bg-[#2E6BFF]/14 px-4 py-2.5 text-xs font-extrabold text-[#99BDFF] transition hover:bg-[#2E6BFF] hover:text-white sm:self-auto"
        >
          <span>All games</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div
        role="list"
        aria-label="Featured TRC games. Scroll horizontally to explore."
        className="flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain scroll-smooth pb-4 pr-1 no-scrollbar"
      >
        {games.map((game) => {
          const subtitle =
            game.id === "property-tycoon"
              ? "Monopoly-style Lagos property board"
              : game.subtitle;
          const poster = FEATURED_POSTER_COPY[game.id] ?? {
            eyebrow: "TRC original",
            tagline: "Choose your next challenge.",
          };

          return (
            <div
              key={game.id}
              role="listitem"
              className="w-[min(82vw,22rem)] shrink-0 snap-start sm:w-[22rem]"
            >
              <Link
                href={game.href}
                className="group block w-full overflow-hidden rounded-3xl border border-white/10 bg-[#0C152E] shadow-[0_18px_36px_-24px_rgba(0,0,0,0.9)] transition hover:-translate-y-1 hover:border-[#5C8EFF]/55 hover:shadow-[0_22px_44px_-24px_rgba(46,107,255,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6BA0FF]"
              >
                <div
                  className="relative aspect-video overflow-hidden bg-[#080F24] [&>div]:!h-full"
                  data-testid={"featured-game-poster-" + game.id}
                  data-poster-mode="static"
                >
                  <GameArtworkPlate gameId={game.id} />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050A18] via-[#050A18]/10 to-transparent" />
                  <div className="absolute left-3 right-3 top-3 z-10 flex items-start justify-between gap-2">
                    <div className="flex min-w-0 flex-col items-start gap-1.5">
                      <span className="rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-md">
                        {game.categoryLabel}
                      </span>
                      <span className="max-w-full truncate rounded-full border border-[#F5C542]/35 bg-[#10111C]/80 px-2.5 py-1 text-[9px] font-extrabold uppercase tracking-[0.11em] text-[#FFE39A] backdrop-blur-md">
                        {poster.eyebrow}
                      </span>
                    </div>
                    <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                      {game.adultOnly18Plus ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/40 bg-black/75 px-2 py-1 text-[10px] font-extrabold text-amber-100 backdrop-blur-md">
                          <ShieldAlert className="h-3 w-3" />
                          18+
                        </span>
                      ) : null}
                      {game.desktopKeyboardOnly ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-300/40 bg-black/75 px-2 py-1 text-[10px] font-extrabold text-violet-100 backdrop-blur-md">
                          <Keyboard className="h-3 w-3" />
                          Desktop
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-3">
                    <div className="min-w-0">
                      <p className="mb-1 text-[9px] font-black uppercase tracking-[0.12em] text-[#FFE39A]">
                        {poster.tagline}
                      </p>
                      <h3 className="truncate font-display text-xl font-black text-white sm:text-2xl">
                        {game.title}
                      </h3>
                    </div>
                    <span className="mb-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#2E6BFF] text-white shadow-lg transition group-hover:translate-x-0.5 group-hover:bg-[#5C8EFF]">
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-3 p-4">
                  <div className="space-y-1.5 text-left">
                    <p className="text-xs font-bold text-[#D5E0F5]">{subtitle}</p>
                    <p className="line-clamp-3 text-[11px] leading-relaxed text-[#AFC0DF]">
                      {game.description}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[#99BDFF]">
                      What you can do
                    </p>
                    <ul className="space-y-1">
                      {game.highlights.slice(0, 2).map((highlight) => (
                        <li
                          key={highlight}
                          className="flex items-start gap-2 text-[10px] leading-relaxed text-[#D5E0F5]"
                        >
                          <span aria-hidden="true" className="mt-0.5 text-[#2CEAA3]">✦</span>
                          <span>{highlight}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="flex items-center justify-between gap-3 border-t border-white/10 pt-2">
                    <p className="truncate text-[10px] font-semibold text-[#93A7CC]">{game.players}</p>
                    <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wide text-[#99BDFF]">
                      Open game <ArrowRight className="ml-1 inline h-3 w-3" />
                    </span>
                  </div>
                </div>
              </Link>
            </div>
          );
        })}
      </div>
      <p className="mt-1 text-[10px] font-semibold text-[var(--trc-ink-muted)]">
        Swipe on mobile or scroll sideways on desktop to explore the featured games.
      </p>
    </section>
  );
}
