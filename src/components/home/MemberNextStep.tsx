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
    <section className="trc-card rounded-3xl p-5 sm:p-6" data-member-home="points">
      <p className="text-sm font-semibold text-amber-200">Your place in the clan</p>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <p className="text-sm text-zinc-300">Points</p>
          <p className="text-2xl font-black text-white">{points.toLocaleString("en-GB")}</p>
        </div>
        <div>
          <p className="text-sm text-zinc-300">Raffle ticket</p>
          <p className="text-2xl font-black text-white">{tickets.toLocaleString("en-GB")}</p>
        </div>
        <div>
          <p className="text-sm text-zinc-300">Next</p>
          <Link href={nextHref} className="mt-1 inline-block text-sm font-semibold text-amber-200">
            {nextLabel}
          </Link>
        </div>
      </div>
    </section>
  );
}
