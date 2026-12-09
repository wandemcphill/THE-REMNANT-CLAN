import { PageFrame } from "@/components/layout/PageChrome";
import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { InteractionBar } from "@/components/interactions/InteractionBar";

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

  const [{ data: events }, { data: ownerOp }] = await Promise.all([
    supabase
      .from("box_events")
      .select("id, title, status, starts_at, host_page_type, host_page_id")
      .eq("host_page_type", "sponsor")
      .eq("host_page_id", sponsor.id)
      .order("starts_at", { ascending: false })
      .limit(12),
    supabase
      .from("trc_sponsor_operators")
      .select("user_id, role")
      .eq("sponsor_id", sponsor.id)
      .eq("role", "owner")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle(),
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

  // Gifts on sponsor pages credit an authorised operator (beneficiary), not the company treasury
  const giftBeneficiary = ownerOp?.user_id || null;
  let giftBeneficiaryLabel: string | null = null;
  if (giftBeneficiary) {
    const { data: ownerProfile } = await supabase
      .from("profiles")
      .select("username, display_name")
      .eq("id", giftBeneficiary)
      .maybeSingle();
    const display =
      (ownerProfile?.display_name || "").trim() ||
      (ownerProfile?.username ? `@${ownerProfile.username}` : "");
    giftBeneficiaryLabel = display || "sponsor operator";
  }

  return (
    <PageFrame>
      <div className="space-y-6">
        <section className="trc-card-glow trc-fade-in rounded-3xl p-6 sm:p-8 space-y-4">
          <p className="trc-eyebrow">Company sponsor</p>
          <div className="flex flex-wrap items-center gap-4">
            {sponsor.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={sponsor.logo_url}
                alt={sponsor.company_name}
                className="h-16 w-16 rounded-2xl border border-amber-400/40 object-cover"
              />
            ) : null}
            <div>
              <h1 className="font-display text-3xl font-bold text-white">
                {sponsor.company_name}
              </h1>
              {sponsor.website ? (
                <a
                  href={sponsor.website}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-amber-200 hover:underline"
                >
                  {sponsor.website}
                </a>
              ) : null}
            </div>
          </div>
          {sponsor.description ? (
            <p className="max-w-2xl text-sm text-zinc-300">{sponsor.description}</p>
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
                    className="font-bold text-amber-200 hover:underline"
                  >
                    {k}
                  </a>
                ) : null
              )}
            </div>
          ) : null}
        </section>

        {Object.keys(business).length > 0 ? (
          <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">Business details</h2>
            <dl className="space-y-2">
              {Object.entries(business).map(([k, v]) =>
                v ? (
                  <div key={k} className="trc-row flex gap-3 text-sm">
                    <dt className="min-w-24 capitalize text-zinc-400">{k}</dt>
                    <dd className="text-zinc-200">{v}</dd>
                  </div>
                ) : null
              )}
            </dl>
          </section>
        ) : null}

        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          {giftBeneficiaryLabel ? (
            <p className="text-sm text-zinc-400">
              Gifts on this page go to{" "}
              <span className="text-amber-200">{giftBeneficiaryLabel}</span> (owner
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

        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Catalogue</h2>
          {products.length === 0 ? (
            <div className="trc-empty">
              <p className="text-sm text-zinc-300">No products listed yet.</p>
            </div>
          ) : (
            <ul>
              {products.map((p, idx) => (
                <li key={`${p.name || "item"}-${idx}`} className="trc-row space-y-2">
                  {p.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.image_url}
                      alt={p.name || "Product"}
                      className="h-32 w-full rounded-xl object-cover"
                    />
                  ) : null}
                  <p className="font-display font-bold text-white">{p.name || "Product"}</p>
                  {p.description ? (
                    <p className="text-sm text-zinc-300">{p.description}</p>
                  ) : null}
                  <p className="text-sm text-amber-200">
                    {p.price || "—"}
                    {p.available === false ? (
                      <span className="ml-2 text-xs text-zinc-400">Unavailable</span>
                    ) : null}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
          <h2 className="font-display text-lg font-bold text-white">Hosted Box Games</h2>
          {(events || []).length === 0 ? (
            <div className="trc-empty">
              <p className="text-sm text-zinc-300">No hosted events yet.</p>
            </div>
          ) : (
            <div>
              {(events || []).map((ev) => (
                <div key={ev.id} className="trc-row text-sm">
                  <Link
                    href="/battles"
                    className="font-display font-bold text-amber-200 hover:underline"
                  >
                    {ev.title}
                  </Link>
                  <p className="text-zinc-400">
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
