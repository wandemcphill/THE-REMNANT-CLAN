import Link from "next/link";
import { Crown, MapPin, Briefcase, CheckCircle2, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export default async function GiftersPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("role", "gifter")
    .order("top_gifter_rank", { ascending: true, nullsFirst: false })
    .order("gifter_coins_manual", { ascending: false });

  const gifters = (data || []) as Profile[];

  return (
    <div className="space-y-6">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
          <Crown className="h-3.5 w-3.5" /> Pillars of Generosity
        </div>
        <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
          Official Gifters Hall &amp; Business Showcase
        </h1>
        <p className="mt-1.5 text-xs sm:text-sm text-zinc-300 max-w-2xl">
          Meet The Remnant Clan&apos;s verified Gifters — discover who they are, where they are based, their businesses &amp; products, and engage with their posts.
        </p>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {gifters.map((g, idx) => (
          <Link
            key={g.id}
            href={`/profile/${g.username}`}
            className="trc-card rounded-2xl p-5 hover:border-amber-400/50 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900 shrink-0">
                    {g.avatar_url && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={g.avatar_url}
                        alt={g.display_name}
                        className="h-full w-full object-cover"
                      />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <h2 className="text-base font-extrabold text-white">
                        {g.display_name}
                      </h2>
                      <CheckCircle2 className="h-4 w-4 text-amber-400" />
                    </div>
                    <div className="text-xs text-zinc-400">
                      {g.tiktok_handle || `@${g.username}`}
                    </div>
                    {(g.city || g.country) && (
                      <div className="mt-1 inline-flex items-center gap-1 text-[11px] text-zinc-300">
                        <MapPin className="h-3 w-3 text-amber-400" />
                        {[g.city, g.country].filter(Boolean).join(", ")}
                      </div>
                    )}
                  </div>
                </div>

                <span className="rounded-full bg-amber-400/20 border border-amber-400/40 px-3 py-1 text-[10px] font-black text-amber-200">
                  #{g.top_gifter_rank || idx + 1} GIFTER
                </span>
              </div>

              {g.bio && (
                <p className="mt-3.5 text-xs text-zinc-300 leading-relaxed">
                  {g.bio}
                </p>
              )}

              {g.business_name && (
                <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
                    <Briefcase className="h-3.5 w-3.5" /> {g.business_name}
                  </div>
                  <p className="mt-1 text-xs text-zinc-300 line-clamp-2">
                    {g.business_description}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
              <span className="font-bold text-amber-300">
                Support Score: {Number(g.gifter_coins_manual || 0).toLocaleString()}
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-white">
                Open Profile &amp; Products <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>
        ))}
      </section>
    </div>
  );
}
