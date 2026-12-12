import { pageMetadata } from "@/lib/seo";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
import { Building2, MapPin, CheckCircle2, ArrowRight, Megaphone } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";
import { withPublicProfileColumns } from "@/lib/public-profile";

export const metadata = pageMetadata("/partners");

export default async function PartnersPage() {
  const supabase = await createClient();
  const [{ data }, { data: companies }] = await Promise.all([
    withPublicProfileColumns((cols) =>
      supabase
        .from("profiles")
        .select(cols)
        .eq("role", "partner")
        .order("created_at", { ascending: true })
    ),
    supabase
      .from("trc_sponsors")
      .select("id, company_name, slug, description, logo_url, website, is_active")
      .eq("is_active", true)
      .order("company_name", { ascending: true }),
  ]);

  // Rows carry only PUBLIC_PROFILE_COLUMNS; hidden columns are absent at runtime.
  const partners = (data || []) as unknown as Profile[];
  const companySponsors = companies || [];

  return (
    
    <PageFrame>
      <DirectoryHubNav activeTab="partners" />
    <div className="space-y-6">
      <section className="trc-sheet trc-texture-adire trc-fade-in rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> Verified Brand Alliance
          </div>
          <h1 className="trc-editorial-title mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
            Official Sponsors &amp; Business Partners
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--trc-ink-muted)]">
            Trusted corporations, SMEs, and entrepreneurs powering Box Battles, Giveaways, and exclusive Clan member offers.
          </p>
        </div>

        <Link
          href="/advertise"
          className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs"
        >
          <Megaphone className="h-4 w-4" />
          <span>Become a TRC Sponsor</span>
        </Link>
      </section>

      {companySponsors.length > 0 ? (
        <section className="trc-sheet rounded-2xl p-5 sm:p-6">
          <h2 className="mb-3 font-display text-lg font-bold text-[var(--trc-ink)]">
            Company sponsors
          </h2>
          <div className="trc-hairline-list">
            {companySponsors.map((s) => (
              <Link
                key={s.id}
                href={`/sponsors/${s.slug}`}
                className="trc-hairline-item block px-1 transition hover:text-[var(--trc-blue)]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-14 w-14 rounded-2xl overflow-hidden border border-[var(--trc-blue)]/40 bg-[var(--trc-blue)]/10 shrink-0 flex items-center justify-center text-[var(--trc-blue)] font-black">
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
                    <p className="font-display font-bold text-[var(--trc-ink)]">{s.company_name}</p>
                    <p className="text-xs text-[var(--trc-ink-muted)] line-clamp-2">
                      {s.description || "Official company sponsor page"}
                    </p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}

      <section className="trc-sheet rounded-2xl p-5 sm:p-6">
        <h2 className="mb-3 font-display text-lg font-bold text-[var(--trc-ink)]">Partner profiles</h2>
        {partners.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Partners"
            title="No partner profiles are listed yet"
            description="Official TRC sponsors and brand partners appear here once onboarded."
          />
        ) : (
        <div className="trc-hairline-list">
        {partners.map((p) => (
          <Link
            key={p.id}
            href={`/profile/${p.username}`}
            className="block py-4 px-1 transition hover:text-[var(--trc-blue)]"
          >
            <div>
              <div className="flex items-center gap-3.5">
                <div className="h-16 w-16 rounded-2xl overflow-hidden border border-[var(--trc-blue)]/40 bg-[var(--trc-blue)]/10 shrink-0">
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
                    <h2 className="font-display text-base font-bold text-[var(--trc-ink)]">
                      {p.business_name || p.display_name}
                    </h2>
                    <CheckCircle2 className="h-4 w-4 text-[var(--trc-blue)]" />
                  </div>
                  <div className="text-xs text-[var(--trc-blue)] font-semibold">
                    {p.business_category || "Official TRC Partner"}
                  </div>
                  {(p.city || p.country) && (
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-[var(--trc-ink-muted)]">
                      <MapPin className="h-3 w-3" />
                      {[p.city, p.country].filter(Boolean).join(", ")}
                    </div>
                  )}
                </div>
              </div>

              <p className="mt-3.5 text-xs text-[var(--trc-ink-muted)] leading-relaxed">
                {p.business_description || p.bio}
              </p>

              {p.business_products && p.business_products.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {p.business_products.map((prod, idx) => (
                    <span
                      key={idx}
                      className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--trc-ink)]"
                    >
                      {prod.name} {prod.price ? `· ${prod.price}` : ""}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center justify-between text-xs">
              <span className="text-[var(--trc-ink-muted)]">Verified TRC Advertiser</span>
              <span className="inline-flex items-center gap-1 font-bold text-[var(--trc-blue)]">
                Open Brand Page <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </div>
          </Link>
        ))}
        </div>
        )}
      </section>
    </div>
    </PageFrame>
  );
}
