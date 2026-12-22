import Link from "next/link";
import { Activity, ArrowRight, Clock3, Gift, Users } from "lucide-react";
import type { Giveaway } from "@/types/database";

type StandardGiveaway = Pick<
  Giveaway,
  "id" | "title" | "prize_summary" | "giveaway_type" | "status" | "entries_count" | "winner_count" | "ends_at"
>;

export type HomeSponsoredGiveaway = {
  id: string;
  slug: string;
  title: string;
  sponsor_name: string | null;
  prize_pool: number | string;
  winner_count: number;
  status: "open" | "drawing" | string;
  draw_at: string | null;
  entries_count: number | string | null;
  is_anonymous?: boolean;
};

function countLabel(value: number | string | null | undefined) {
  const count = Number(value ?? 0);
  return Number.isFinite(count) ? count.toLocaleString("en-NG") : "0";
}

function dateLabel(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(date);
}

function signupHref(nextPath: string) {
  return `/auth?mode=register&next=${encodeURIComponent(nextPath)}`;
}

export function ActiveGiveawaysSpotlight({
  standardGiveaways,
  sponsoredGiveaways,
  isAuthenticated,
}: {
  standardGiveaways: StandardGiveaway[];
  sponsoredGiveaways: HomeSponsoredGiveaway[];
  isAuthenticated: boolean;
}) {
  const standard = standardGiveaways.filter((giveaway) => giveaway.status === "active");
  const sponsored = sponsoredGiveaways.filter((giveaway) =>
    giveaway.status === "open" || giveaway.status === "drawing"
  );
  const total = standard.length + sponsored.length;

  return (
    <section
      id="active-giveaways"
      aria-labelledby="active-giveaways-title"
      className="relative overflow-hidden rounded-3xl border border-[#F5C542]/35 bg-gradient-to-br from-[#17152A] via-[#0B1730] to-[#07101F] p-5 shadow-xl sm:p-7"
      data-active-giveaways-spotlight
    >
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#F5C542]/10 blur-3xl" />
      <div className="relative z-10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5C542]/35 bg-[#F5C542]/10 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-[#FDE68A]">
              <Gift className="h-3.5 w-3.5" /> Public giveaway board
            </span>
            <h2 id="active-giveaways-title" className="mt-2 font-display text-2xl font-black text-white sm:text-3xl">
              Enter a giveaway. Watch the draw.
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#C9D6EE] sm:text-sm">
              Active giveaways appear here first. Anyone can monitor the public entry total and draw status; sign-up is required only when you enter.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isAuthenticated ? (
              <Link
                href={signupHref("/giveaways")}
                className="inline-flex min-h-10 shrink-0 items-center rounded-xl bg-[#F5C542] px-4 text-xs font-black text-[#171717] hover:brightness-105"
              >
                Sign up to enter
              </Link>
            ) : null}
            <Link
              href="/giveaways"
              className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 text-xs font-extrabold text-white transition hover:border-[#F5C542]/60 hover:bg-white/10"
            >
              All giveaways <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {total === 0 ? (
          <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-5">
            <p className="text-sm font-bold text-white">No active giveaways at this moment.</p>
            <p className="mt-1 text-xs text-[#A7B6D0]">You can still view completed draws and announced winners on the public giveaway board.</p>
            <Link href="/giveaways" className="mt-3 inline-flex min-h-10 items-center gap-2 text-xs font-black text-[#FDE68A] hover:underline">
              Monitor the giveaway board <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {sponsored.slice(0, 3).map((giveaway) => {
              const href = `/giveaways/${giveaway.slug}`;
              const drawing = giveaway.status === "drawing";
              return (
                <article key={giveaway.id} className="flex min-w-0 flex-col rounded-2xl border border-[#F5C542]/25 bg-[#080F25]/85 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">Sponsored TRC Coin giveaway</span>
                    <span className={`rounded-full px-2 py-1 text-[9px] font-black uppercase ${drawing ? "bg-emerald-400/15 text-emerald-200" : "bg-blue-400/15 text-blue-200"}`}>
                      {drawing ? "Drawing live" : "Entries open"}
                    </span>
                  </div>
                  <h3 className="mt-3 line-clamp-2 font-display text-base font-bold text-white">{giveaway.title}</h3>
                  <p className="mt-1 text-[11px] text-[#A7B6D0]">By {giveaway.is_anonymous ? "Anonymous Sponsor" : giveaway.sponsor_name || "TRC Sponsor"}</p>
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                      <div className="text-[10px] text-[#A7B6D0]">Prize pool</div>
                      <div className="mt-1 text-sm font-black text-[#FDE68A]">{countLabel(giveaway.prize_pool)} TRC</div>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                      <div className="text-[10px] text-[#A7B6D0]">Public entry count</div>
                      <div className="mt-1 flex items-center gap-1.5 text-sm font-black text-white"><Users className="h-3.5 w-3.5 text-[#2CEAA3]" />{countLabel(giveaway.entries_count)}</div>
                    </div>
                  </div>
                  {drawing ? (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-200"><Activity className="h-3.5 w-3.5" /> System draw in progress</p>
                  ) : dateLabel(giveaway.draw_at) ? (
                    <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#A7B6D0]"><Clock3 className="h-3.5 w-3.5" /> Draw: {dateLabel(giveaway.draw_at)} WAT</p>
                  ) : null}
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Link href={href} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#F5C542] px-3 text-xs font-black text-[#171717] hover:brightness-105">
                      {drawing ? "Watch draw" : "Monitor giveaway"}
                    </Link>
                    {!isAuthenticated ? (
                      <Link href={signupHref(href)} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-white/20 px-3 text-xs font-bold text-white hover:bg-white/10">
                        Sign up to enter
                      </Link>
                    ) : null}
                  </div>
                </article>
              );
            })}

            {standard.slice(0, Math.max(0, 3 - sponsored.slice(0, 3).length)).map((giveaway) => (
              <article key={giveaway.id} className="flex min-w-0 flex-col rounded-2xl border border-white/10 bg-[#080F25]/85 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#6EE7B7]">TRC community giveaway</span>
                  <span className="rounded-full bg-emerald-400/15 px-2 py-1 text-[9px] font-black uppercase text-emerald-200">Entries open</span>
                </div>
                <h3 className="mt-3 line-clamp-2 font-display text-base font-bold text-white">{giveaway.title}</h3>
                <p className="mt-1 text-sm font-black text-[#FDE68A]">{giveaway.prize_summary}</p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-[10px] text-[#A7B6D0]">Winners</div>
                    <div className="mt-1 text-sm font-black text-white">{giveaway.winner_count}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="text-[10px] text-[#A7B6D0]">Public entry count</div>
                    <div className="mt-1 flex items-center gap-1.5 text-sm font-black text-white"><Users className="h-3.5 w-3.5 text-[#2CEAA3]" />{countLabel(giveaway.entries_count)}</div>
                  </div>
                </div>
                {dateLabel(giveaway.ends_at) ? <p className="mt-3 inline-flex items-center gap-1.5 text-[11px] text-[#A7B6D0]"><Clock3 className="h-3.5 w-3.5" /> Ends: {dateLabel(giveaway.ends_at)} WAT</p> : null}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  <Link href="/giveaways" className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2E6BFF] px-3 text-xs font-black text-white hover:brightness-105">
                    Monitor giveaway
                  </Link>
                  {!isAuthenticated ? (
                    <Link href={signupHref("/giveaways")} className="inline-flex min-h-10 flex-1 items-center justify-center rounded-lg border border-white/20 px-3 text-xs font-bold text-white hover:bg-white/10">
                      Sign up to enter
                    </Link>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
