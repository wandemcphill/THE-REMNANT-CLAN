"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Radio,
  Tv,
  Swords,
  Gamepad2,
  BookOpen,
  Gift,
  Target,
  Sparkles,
  Search,
  Trophy,
  Flame,
  Building2,
  Dices,
  Goal,
  Spade,
  Coins,
  SpellCheck,
  Grid2x2,
  LayoutGrid,
  Mic2,
} from "lucide-react";
import {
  STAGE_RAIL_LINKS,
  isNavLinkActive,
} from "@/lib/layout/world-config";
import { ThemeSwitcher } from "@/components/theme/ThemeProvider";

const ICON_BY_HREF: Record<string, typeof Radio> = {
  "/games": LayoutGrid,
  "/host": Mic2,
  "/live": Radio,
  "/chase": Flame,
  "/arena": Gamepad2,
  "/arena/drop-zone": Coins,
  "/property-tycoon": Building2,
  "/ludo": Dices,
  "/games/whot-arena": Spade,
  "/games/scrabble": SpellCheck,
  "/games/checkers": Grid2x2,
  "/penalty-clash": Goal,
  "/leaderboards": Trophy,
  "/live/stage": Tv,
  "/battles": Swords,
  "/quizzes": BookOpen,
  "/giveaways": Gift,
  "/missions": Target,
  "/recap": Sparkles,
};

/**
 * Slim 64px Icon-Only Studio Left Rail for World 2 (Stage).
 */
export function StageIconRail({
  isLiveNow,
  onOpenSearch,
}: {
  isLiveNow: boolean;
  onOpenSearch: () => void;
}) {
  const pathname = usePathname() || "/";

  return (
    <aside
      aria-label="Stage Studio Navigation"
      className="hidden lg:flex self-start w-16 shrink-0 flex-col items-center justify-start gap-3 border-r border-b border-[var(--trc-border)] bg-[var(--trc-surface)] py-3 sticky top-[6.25rem] max-h-[calc(100vh-6.25rem)] overflow-y-auto rounded-br-2xl"
    >
      <div className="flex flex-col items-center gap-1.5 w-full px-1.5">
        {STAGE_RAIL_LINKS.map((item) => {
          const Icon = ICON_BY_HREF[item.href] || Radio;
          const active = isNavLinkActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={item.label}
              aria-current={active ? "page" : undefined}
              className={`relative flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-2 text-[10px] font-extrabold transition ${
                active
                  ? "bg-[var(--trc-flame)]/20 text-[var(--trc-flame)] border border-[var(--trc-flame)]/45"
                  : "text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] border border-transparent"
              }`}
            >
              {item.href === "/live" && isLiveNow ? (
                <span
                  className="absolute top-1.5 right-2 h-1.5 w-1.5 rounded-full bg-[var(--trc-flame)] animate-pulse"
                  aria-hidden
                />
              ) : null}
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">
                {item.shortLabel || item.label}
              </span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenSearch}
          title="Everything else (Ctrl+K)"
          className="mt-1 flex w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-2 text-[10px] font-bold text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] cursor-pointer"
        >
          <Search className="h-4 w-4" />
          <span>More</span>
        </button>
      </div>

      <div className="px-1">
        <ThemeSwitcher iconOnly placement="top" align="left" />
      </div>
    </aside>
  );
}
