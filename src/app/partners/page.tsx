import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { Building2, MapPin, CheckCircle2, ArrowRight, Megaphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export default async function PartnersPage() {
  const supabase = await createClient();
  const [{ data }, { data: companies }] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "partner")
      .order("created_at", { ascending: true }),
    supabase
      .from("trc_sponsors")
      .select("id, company_name, slug, description, logo_url, website, is_active")
      .eq("is_active", true)
      .order("company_name", { ascending: true }),
  ]);

  const partners = (data || []) as Profile[];
  const companySponsors = companies || [];

  return (
    
    <PageFrame>
    <div className="space-y-6">
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            <Building2 className="h-3.5 w-3.5" /> Verified Brand Alliance
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
            Official Sponsors &amp; Business Partners
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
            Trusted corporations, SMEs, and entrepreneurs powering Box Battles, Giveaways, and exclusive Clan member offers.
          </p>
        </div>

        <Link
          href="/advertise"
          className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs"
        >
          <Megaphone className="h-4 w-4" />
          <span>Become a TRC Sponsor</span>
        </Link>
      </section>

      {companySponsors.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-amber-300">
            Company sponsors
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {companySponsors.map((s) => (
              <Link
                key={s.id}
                href={`/sponsors/${s.slug}`}
                className="trc-card rounded-2xl p-5 hover:border-amber-400/50 transition"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-14 w-14 rounded-2xl overflow-hidden border-2 border-amber-400/60 bg-zinc-900 shrink-0 flex items-center justify-center text-amber-300 font-black">
                    {s.logo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={s.logo_url}
                        alt={s.company_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      s.company_name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div>
                    <p className="font-extrabold text-white">{s.company_name}</p>
                    <p className="text-xs text-zinc-400 line-clamp-2">
                      {s.description || "Official company sponsor page"}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {partners.map((p) => (
          <Link
            key={p.id}
            href={`/profile/${p.username}`}
            className="trc-card rounded-2xl p-5 hover:border-amber-400/50 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-3.5">
                <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400/60 bg-zinc-900 shrink-0">
                  {p.avatar_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.avatar_url}
                      alt={p.display_name}
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-extrabold text-white">
                      {p.business_name || p.display_name}
                    </h2>
                    <CheckCircle2 className="h-4 w-4 text-amber-400" />
                  </div>
                  <div className="text-xs text-amber-300 font-semibold">
                    {p.business_category || "Official TRC Partner"}
                  </div>
                  {(p.city || p.country) && (
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <MapPin className="h-3 w-3" />
                      {[p.city, p.country].filter(Boolean).join(", ")}
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-3.5 text-xs text-zinc-300 leading-relaxed">
                {p.business_description || p.bio}
              </p>

              {p.business_products && p.business_products.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.business_products.map((prod, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg bg-black/45 border border-white/10 px-2.5 py-1 text-[11px] text-zinc-200"
                    >
                      {prod.name} {prod.price ? `· ${prod.price}` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs">
              <span className="text-zinc-400">Verified TRC Advertiser</span>
              <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                Open Brand Page <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>
        ))}
      </section>
    </div>
    </PageFrame>
  );
}
