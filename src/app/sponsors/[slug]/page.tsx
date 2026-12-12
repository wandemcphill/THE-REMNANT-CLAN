import { PageFrame } from "@/components/layout/PageChrome";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { InteractionBar } from "@/components/interactions/InteractionBar";
import { EmptyState } from "@/components/ui/StatePrimitives";

type SponsorProduct = {
  name?: string;
  description?: string;
  price?: string;
  image_url?: string;
  available?: boolean;
};

export default async function CompanySponsorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: sponsor } = await supabase
    .from("trc_sponsors")
    .select(
      "id, company_name, slug, description, website, logo_url, social_links, products, business_details, is_active"
    )
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (!sponsor) notFound();

  const [{ data: events }, { data: beneficiaryData }, { data: activeCampaignsData }] =
    await Promise.all([
      supabase
        .from("box_events")
        .select("id, title, status, starts_at, host_page_type, host_page_id")
        .eq("host_page_type", "sponsor")
        .eq("host_page_id", sponsor.id)
        .order("starts_at", { ascending: false })
        .limit(12),
      supabase.rpc("trc_sponsor_public_gift_beneficiary", {
        p_sponsor_id: sponsor.id,
      }),
      supabase.rpc("trc_campaign_list_active"),
    ]);

  const products = Array.isArray(sponsor.products)
    ? (sponsor.products as SponsorProduct[])
    : [];
  const social =
    sponsor.social_links && typeof sponsor.social_links === "object"
      ? (sponsor.social_links as Record<string, string>)
      : {};
  const business =
    sponsor.business_details && typeof sponsor.business_details === "object"
      ? (sponsor.business_details as Record<string, string>)
      : {};

  // Gifts on sponsor pages credit an authorised owner operator (beneficiary), not the company treasury.
  const beneficiary =
    beneficiaryData && typeof beneficiaryData === "object"
      ? (beneficiaryData as {
          user_id?: string | null;
          username?: string | null;
          display_name?: string | null;
        })
      : null;
  const giftBeneficiary = beneficiary?.user_id || null;
  const giftBeneficiaryLabel = giftBeneficiary
    ? (beneficiary?.display_name || "").trim() ||
      (beneficiary?.username ? `@${beneficiary.username}` : "sponsor operator")
    : null;

  const sponsorCampaigns = Array.isArray(activeCampaignsData)
    ? (
        activeCampaignsData as Array<{
          id: string;
          title: string;
          description?: string | null;
          reward_amount: number | string;
          sponsor_id?: string | null;
          ends_at?: string | null;
        }>
      ).filter((c) => c.sponsor_id === sponsor.id)
    : [];

  return (
    <PageFrame>
      <div className="space-y-6">
        <section className="trc-sheet trc-texture-adire trc-fade-in rounded-2xl p-6 sm:p-8 space-y-4">
          <p className="trc-eyebrow">Company sponsor</p>
          <div className="flex flex-wrap items-center gap-4">
            {sponsor.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sponsor.logo_url}
                alt={sponsor.company_name}
                className="h-16 w-16 rounded-2xl border border-[var(--trc-border-strong)] object-cover"
              />
            ) : null}
            <div>
              <h1 className="trc-editorial-title text-3xl font-bold text-[var(--trc-ink)]">
                {sponsor.company_name}
              </h1>
              {sponsor.website ? (
                <a
                  href={sponsor.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-[var(--trc-blue)] hover:underline"
                >
                  {sponsor.website}
                </a>
              ) : null}
            </div>
          </div>
          {sponsor.description ? (
            <p className="max-w-2xl text-sm text-[var(--trc-ink-muted)]">{sponsor.description}</p>
          ) : null}
          {Object.keys(social).length > 0 ? (
            <div className="flex flex-wrap gap-3 text-sm">
              {Object.entries(social).map(([k, v]) =>
                v ? (
                  <a
                    key={k}
                    href={v}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-[var(--trc-blue)] hover:underline"
                  >
                    {k}
                  </a>
                ) : null
              )}
            </div>
          ) : null}
        </section>

        {Object.keys(business).length > 0 ? (
          <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Business details</h2>
            <dl className="trc-hairline-list">
              {Object.entries(business).map(([k, v]) =>
                v ? (
                  <div key={k} className="trc-hairline-item flex gap-3 px-1 text-sm">
                    <dt className="min-w-24 capitalize text-[var(--trc-ink-muted)]">{k}</dt>
                    <dd className="text-[var(--trc-ink)]">{v}</dd>
                  </div>
                ) : null
              )}
            </dl>
          </section>
        ) : null}

        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          {giftBeneficiaryLabel ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">
              Gifts on this page go to{" "}
              <span className="font-semibold text-[var(--trc-blue)]">{giftBeneficiaryLabel}</span> (owner
              operator) — not {sponsor.company_name}&apos;s company treasury.
            </p>
          ) : null}
          <InteractionBar
            context={{
              pageType: "sponsor",
              pageId: sponsor.id,
              contentType: "sponsor",
              contentId: sponsor.id,
            }}
            signedIn={Boolean(user)}
            beneficiaryProfileId={giftBeneficiary || undefined}
            beneficiaryLabel={giftBeneficiaryLabel || undefined}
            shareUrl={`/sponsors/${sponsor.slug}`}
            shareTitle={sponsor.company_name}
            showGift={Boolean(giftBeneficiary)}
          />
        </section>

        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Catalogue</h2>
          {products.length === 0 ? (
            <EmptyState variant="inline" title="No products listed yet." />
          ) : (
            <ul className="trc-hairline-list">
              {products.map((p, idx) => (
                <li key={`${p.name || "item"}-${idx}`} className="trc-hairline-item space-y-2 px-1 py-4">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.image_url}
                      alt={p.name || "Product"}
                      className="h-32 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  <p className="font-display font-bold text-[var(--trc-ink)]">{p.name || "Product"}</p>
                  {p.description ? (
                    <p className="text-sm text-[var(--trc-ink-muted)]">{p.description}</p>
                  ) : null}
                  <p className="text-sm font-semibold text-[var(--trc-blue)]">
                    {p.price || "—"}
                    {p.available === false ? (
                      <span className="ml-2 text-xs text-[var(--trc-ink-muted)]">Unavailable</span>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {sponsorCampaigns.length > 0 ? (
          <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
                Active promotional campaigns
              </h2>
              <Link
                href="/wallet/campaigns"
                className="text-xs font-semibold text-[var(--trc-blue)] hover:underline"
              >
                Open campaigns desk →
              </Link>
            </div>
            <ul className="trc-hairline-list">
              {sponsorCampaigns.map((camp) => (
                <li key={camp.id} className="trc-hairline-item space-y-1 px-1 text-sm">
                  <Link
                    href="/wallet/campaigns"
                    className="font-display font-bold text-[var(--trc-blue)] hover:underline"
                  >
                    {camp.title}
                  </Link>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    Up to {camp.reward_amount} Promotional TRC (manual evidence review)
                    {camp.ends_at
                      ? ` · ends ${new Date(camp.ends_at).toLocaleDateString()}`
                      : ""}
                  </p>
                  {camp.description ? (
                    <p className="text-xs text-[var(--trc-ink-muted)]">{camp.description}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">Hosted Box Games</h2>
          {(events || []).length === 0 ? (
            <EmptyState variant="inline" title="No hosted events yet." />
          ) : (
            <div className="trc-hairline-list">
              {(events || []).map((ev) => (
                <div key={ev.id} className="trc-hairline-item px-1 text-sm">
                  <Link
                    href="/battles"
                    className="font-display font-bold text-[var(--trc-blue)] hover:underline"
                  >
                    {ev.title}
                  </Link>
                  <p className="text-[var(--trc-ink-muted)]">
                    {ev.status}
                    {ev.starts_at
                      ? ` · ${new Date(ev.starts_at).toLocaleString()}`
                      : ""}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </PageFrame>
  );
}
