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
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        Company sponsor
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {sponsor.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sponsor.logo_url}
            alt={sponsor.company_name}
            className="h-16 w-16 rounded-2xl border border-amber-400/40 object-cover"
          />
        ) : null}
        <div>
          <h1 className="font-serif text-3xl text-zinc-50">{sponsor.company_name}</h1>
          {sponsor.website ? (
            <a
              href={sponsor.website}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-amber-300 hover:underline"
            >
              {sponsor.website}
            </a>
          ) : null}
        </div>
      </div>
      {sponsor.description ? (
        <p className="mt-4 text-sm text-zinc-300">{sponsor.description}</p>
      ) : null}

      {Object.keys(social).length > 0 ? (
        <ul className="mt-4 flex flex-wrap gap-3 text-sm">
          {Object.entries(social).map(([k, v]) =>
            v ? (
              <li key={k}>
                <a
                  href={v}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-200/90 hover:underline"
                >
                  {k}
                </a>
              </li>
            ) : null
          )}
        </ul>
      ) : null}

      {Object.keys(business).length > 0 ? (
        <section className="mt-8">
          <h2 className="text-lg font-semibold text-zinc-100">Business details</h2>
          <dl className="mt-3 space-y-2 text-sm text-zinc-300">
            {Object.entries(business).map(([k, v]) =>
              v ? (
                <div key={k} className="flex gap-2">
                  <dt className="min-w-24 capitalize text-zinc-500">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ) : null
            )}
          </dl>
        </section>
      ) : null}

      <div className="mt-6">
        {giftBeneficiaryLabel ? (
          <p className="mb-2 text-xs text-zinc-500">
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
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-zinc-100">Catalogue</h2>
        {products.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-500">No products listed yet.</p>
        ) : (
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {products.map((p, idx) => (
              <li
                key={`${p.name || "item"}-${idx}`}
                className="rounded-xl border border-zinc-800 bg-zinc-950/50 p-4"
              >
                {p.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.image_url}
                    alt={p.name || "Product"}
                    className="mb-3 h-32 w-full rounded-lg object-cover"
                  />
                ) : null}
                <p className="font-semibold text-zinc-100">{p.name || "Product"}</p>
                {p.description ? (
                  <p className="mt-1 text-sm text-zinc-400">{p.description}</p>
                ) : null}
                <p className="mt-2 text-sm text-amber-200">
                  {p.price || "—"}
                  {p.available === false ? (
                    <span className="ml-2 text-xs text-zinc-500">Unavailable</span>
                  ) : null}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-zinc-100">Hosted Box Games</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {(events || []).length === 0 ? (
            <li className="py-4 text-sm text-zinc-500">No hosted events yet.</li>
          ) : (
            (events || []).map((ev) => (
              <li key={ev.id} className="py-4 text-sm">
                <Link
                  href="/battles"
                  className="font-semibold text-amber-200 hover:underline"
                >
                  {ev.title}
                </Link>
                <p className="text-zinc-500">
                  {ev.status}
                  {ev.starts_at
                    ? ` · ${new Date(ev.starts_at).toLocaleString()}`
                    : ""}
                </p>
              </li>
            ))
          )}
        </ul>
      </section>
    </PageFrame>
  );
}
