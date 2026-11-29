import Link from "next/link";
import { Globe2, Users, ExternalLink, Calendar, ArrowRight } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { AffiliateCommunity, Profile } from "@/types/database";
import { VerificationRequestTrigger } from "@/components/auth/VerificationRequestModal";

export default async function AffiliatesPage() {
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    { data },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("affiliate_communities")
      .select("*")
      .order("community_member_count", { ascending: false }),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  const affiliates = (data || []) as AffiliateCommunity[];

  return (
    <div className="space-y-6">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-sky-300">
            <Globe2 className="h-3.5 w-3.5" /> Creator Collaboration Network
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
            Affiliate Creator Hub
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Explore fellow TikTok Box Game Hosts partnered with The Remnant Clan. View their weekly schedules, upcoming box games, community numbers, and jump directly to their TikTok pages in one click.
          </p>
        </div>

        <VerificationRequestTrigger
          currentUser={currentUser}
          requestType="affiliate"
          buttonLabel="Apply as Affiliate Host"
        />
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {affiliates.map((aff) => (
          <div
            key={aff.id}
            className="trc-card rounded-2xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              {aff.banner_url && (
                <div className="h-36 relative bg-black">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={aff.banner_url}
                    alt={aff.community_name}
                    className="h-full w-full object-cover opacity-75"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101016] to-transparent" />
                </div>
              )}

              <div className="p-5 -mt-8 relative z-10">
                <div className="flex items-end justify-between gap-3">
                  <div className="flex items-end gap-3">
                    <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900 shrink-0">
                      {aff.avatar_url && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={aff.avatar_url}
                          alt={aff.host_name}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-white">
                        {aff.community_name}
                      </h2>
                      <div className="text-xs text-amber-300 font-semibold">
                        Host: {aff.host_name}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-black/60 border border-amber-400/35 px-3 py-1.5 text-right">
                    <div className="text-sm font-black text-amber-300 flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {aff.community_member_count.toLocaleString()}
                    </div>
                    <div className="text-[9px] text-zinc-400 uppercase">
                      Community Members
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-xs text-zinc-300 leading-relaxed">
                  {aff.what_they_do}
                </p>

                {aff.weekly_schedule && aff.weekly_schedule.length > 0 && (
                  <div className="mt-3 rounded-xl bg-black/40 border border-white/10 p-3 space-y-1">
                    <div className="text-[10px] font-bold uppercase text-zinc-400 flex items-center gap-1">
                      <Calendar className="h-3 w-3 text-amber-300" /> Weekly Schedule Preview
                    </div>
                    {aff.weekly_schedule.slice(0, 2).map((s, idx) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs"
                      >
                        <span className="text-zinc-200 font-medium">{s.show}</span>
                        <span className="text-amber-300 text-[11px]">
                          {s.day} · {s.time}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 pt-0 flex flex-wrap items-center gap-2.5">
              <Link
                href={`/affiliates/${aff.slug}`}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-white hover:border-amber-400/40"
              >
                <span>Open Affiliate Page</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>

              <a
                href={aff.tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 trc-gold-btn inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs"
              >
                <span>Open on TikTok</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}
