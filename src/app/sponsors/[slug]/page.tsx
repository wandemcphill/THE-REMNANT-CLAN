import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function CompanySponsorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();
  const { data: sponsor } = await supabase
    .from("trc_sponsors")
    .select("id, company_name, slug, description, website, logo_url, is_active")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (!sponsor) notFound();

  const { data: events } = await supabase
    .from("box_events")
    .select("id, title, status, starts_at, host_page_type, host_page_id")
    .eq("host_page_type", "sponsor")
    .eq("host_page_id", sponsor.id)
    .order("starts_at", { ascending: false })
    .limit(12);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        Company sponsor
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {sponsor.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sponsor.logo_url}
            alt={sponsor.company_name}
            className="h-16 w-16 rounded-2xl object-cover border border-amber-400/40"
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

      <section className="mt-10">
        <h2 className="text-lg font-semibold text-zinc-100">Hosted Box Games</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {(events || []).length === 0 ? (
            <li className="py-4 text-sm text-zinc-500">No hosted events yet.</li>
          ) : (
            (events || []).map((ev) => (
              <li key={ev.id} className="py-4 text-sm">
                <Link href="/battles" className="font-semibold text-amber-200 hover:underline">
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
    </div>
  );
}
