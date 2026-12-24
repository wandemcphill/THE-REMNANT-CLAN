import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { CSSProperties } from "react";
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

const POSTER_SPRITE = "/images/home/game-posters/featured-games-sprite.webp";

const POSTER_POSITIONS: Record<string, string> = {
  boxing: "0% 0%",
  japa: "50% 0%",
  danfo: "100% 0%",
  whot: "0% 100%",
  "property-tycoon": "50% 100%",
  checkers: "100% 100%",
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
            Pick your next challenge. Each game has its own promotional poster and a quick look at what you can do.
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
          const posterPosition = POSTER_POSITIONS[game.id] ?? "50% 50%";
          const posterStyle: CSSProperties = {
            backgroundImage: `url("${POSTER_SPRITE}")`,
            backgroundSize: "300% 200%",
            backgroundPosition: posterPosition,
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
                  role="img"
                  aria-label={`TRC ${game.title} promotional poster. ${game.description}`}
                  className="relative aspect-[4/5] overflow-hidden bg-[#080F24] bg-no-repeat"
                  data-testid={"featured-game-poster-" + game.id}
                  data-poster-mode="raster"
                  data-poster-position={posterPosition}
                  style={posterStyle}
                >
                  {game.desktopKeyboardOnly ? (
                    <span className="absolute right-3 top-3 rounded-full border border-violet-300/50 bg-[#100D25]/90 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-violet-100 shadow-lg">
                      Desktop
                    </span>
                  ) : null}
                  {game.adultOnly18Plus ? (
                    <span className="absolute left-3 top-3 rounded-full border border-amber-300/55 bg-[#21170A]/90 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-amber-100 shadow-lg">
                      18+
                    </span>
                  ) : null}
                  <span className="sr-only">{game.title}</span>
                </div>

                <div className="flex flex-col gap-3 p-4">
                  <div className="space-y-1.5 text-left">
                    <p className="text-[9px] font-black uppercase tracking-[0.15em] text-[#99BDFF]">
                      {game.categoryLabel}
                    </p>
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
