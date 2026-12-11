import Link from "next/link";

export function MemberNextStep({
  points,
  tickets,
  nextLabel,
  nextHref,
}: {
  points: number;
  tickets: number;
  nextLabel: string;
  nextHref: string;
}) {
  return (
    <section className="trc-card rounded-3xl p-4 sm:p-5" data-member-home="points">
      <p className="trc-eyebrow">Your place in the clan</p>
      <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        <div className="min-w-0">
          <p className="text-xs text-zinc-400 sm:text-sm">Points</p>
          <p className="font-display text-xl font-bold tabular-nums text-white sm:text-2xl">
            {points.toLocaleString("en-GB")}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-zinc-400 sm:text-sm">Tickets</p>
          <p className="font-display text-xl font-bold tabular-nums text-white sm:text-2xl">
            {tickets.toLocaleString("en-GB")}
          </p>
        </div>
        <div className="min-w-0">
          <p className="text-xs text-zinc-400 sm:text-sm">Next</p>
          <Link
            href={nextHref}
            className="mt-0.5 inline-block text-sm font-semibold leading-snug text-amber-200 hover:text-amber-100"
          >
            {nextLabel}
          </Link>
        </div>
      </div>
    </section>
  );
}
