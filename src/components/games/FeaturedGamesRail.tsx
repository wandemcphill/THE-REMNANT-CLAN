import Link from "next/link";
import { ArrowRight, Keyboard, ShieldAlert, Video } from "lucide-react";
import { FeaturedGameClip } from "@/components/games/FeaturedGameClip";
import { AnimatedStickerCover } from "@/components/discovery/AnimatedStickerCover";
import { FeaturedGameStoryPreview } from "@/components/games/FeaturedGameStoryPreview";
import { FeaturedBoxingStoryPreview } from "@/components/games/FeaturedBoxingStoryPreview";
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
  | "previewVideoSrc"
>;

export function FeaturedGamesRail({
  games,
}: {
  games: readonly FeaturedGamesRailItem[];
}) {
  if (games.length === 0) return null;

  return (
    <div className="relative">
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
            <div className="relative aspect-video overflow-hidden bg-[#080F24] [&>div]:!h-full">
              <AnimatedStickerCover className="h-full w-full">
                <GameArtworkPlate gameId={game.id} />
              </AnimatedStickerCover>
              {game.previewVideoSrc ? (
                <FeaturedGameClip src={game.previewVideoSrc} />
              ) : game.id === "boxing" ? (
                <FeaturedBoxingStoryPreview />
              ) : game.id === "japa" || game.id === "danfo" ? (
                <FeaturedGameStoryPreview gameId={game.id} />
              ) : null}
              <div className="absolute inset-0 bg-gradient-to-t from-[#050A18] via-[#050A18]/10 to-transparent" />
              <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start justify-between gap-2">
                <span className="rounded-full border border-white/20 bg-black/65 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white backdrop-blur-md">
                  {game.categoryLabel}
                </span>
                <div className="flex flex-wrap justify-end gap-1.5">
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
                  {game.previewVideoSrc ? (
                    <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-[#FF5A36] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white">
                      <Video className="h-3 w-3" />
                      Gameplay clip
                    </span>
                  ) : (
                    <span className="mb-1 inline-block rounded-full border border-white/20 bg-black/60 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-white/85">
                      Game preview
                    </span>
                  )}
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
                <p className="text-[9px] font-black uppercase tracking-[0.16em] text-[#99BDFF]">What you can do</p>
                <ul className="space-y-1">
                  {game.highlights.slice(0, 2).map((highlight) => (
                    <li key={highlight} className="flex items-start gap-2 text-[10px] leading-relaxed text-[#D5E0F5]">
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
    </div>
  );
}
