import Link from "next/link";

export function MemberNextStep({
  points,
  tickets,
  nextLabel,
  nextHref,
  compact = false,
}: {
  points: number;
  tickets: number;
  nextLabel: string;
  nextHref: string;
  compact?: boolean;
}) {
  return (
    <section
      className={
        compact
          ? "rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/75 p-3.5"
          : "trc-card rounded-3xl p-4 sm:p-5"
      }
      data-member-home="points"
    >
      <p className="trc-eyebrow">Your place in the clan</p>
      <div className="mt-2.5 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="min-w-0">
          <p className="text-xs text-[var(--trc-ink-muted)] sm:text-sm">Points</p>
          <p className="font-display text-xl font-bold tabular-nums text-[var(--trc-ink)] sm:text-2xl">
            {points.toLocaleString("en-GB")}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[var(--trc-ink-muted)] sm:text-sm">Tickets</p>
          <p className="font-display text-xl font-bold tabular-nums text-[var(--trc-ink)] sm:text-2xl">
            {tickets.toLocaleString("en-GB")}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-[var(--trc-ink-muted)] sm:text-sm">Next</p>
          <Link
            href={nextHref}
            className="mt-0.5 inline-block text-sm font-bold leading-snug text-[var(--trc-blue)] hover:underline"
          >
            {nextLabel}
          </Link>
        </div>
      </div>
    </section>
  );
}
