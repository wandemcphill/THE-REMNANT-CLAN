import { pageMetadata } from "@/lib/seo";
import Link from "next/link";
import { EmptyState } from "@/components/ui/StatePrimitives";
import { Users, Gift, Sparkles } from "lucide-react";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import type { Giveaway, Profile } from "@/types/database";
import { VerificationRequestTrigger } from "@/components/auth/VerificationRequestModal";

export const metadata = pageMetadata("/subscribers");

export default async function SubscribersPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: subscribers },
    { data: subGiveaways },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("profiles")
      .select("id, tiktok_handle, avatar_url")
      .eq("is_subscriber", true)
      .order("created_at", { ascending: true }),
    supabase
      .from("giveaways")
      .select("*")
      .eq("audience_scope", "subscribers_only")
      .eq("status", "active"),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) throw new Error("Unable to load your member profile");
    currentUser = (me as unknown as Profile | null) ?? null;
  }

  const list = subscribers || [];
  const programs = (subGiveaways || []) as Giveaway[];

  return (
    <PageFrame>
      <DirectoryHubNav activeTab="subscribers" />
    <div className="space-y-6">
      {/* Header */}
      <section className="trc-sheet rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" /> Official TikTok Subscribers Roll
          </div>
          <h1 className="trc-editorial-title mt-1 text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
            Mumcy Imisi&apos;s Subscribers ({list.length.toLocaleString()})
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-[var(--trc-ink-soft)]">
            Verified community members subscribed to Mumcy Imisi on TikTok and registered on TRC. Subscribers unlock exclusive appreciation giveaways and special Clan programs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <VerificationRequestTrigger
            currentUser={currentUser}
            requestType="subscriber"
            buttonLabel="I'm Subscribed — Verify Me"
          />
          <Link
            href="/giveaways"
            className="trc-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs"
          >
            <Gift className="h-4 w-4" />
            <span>Subscriber Giveaways ({programs.length})</span>
          </Link>
        </div>
      </section>

      {/* Active Subscriber-Only Programs Banner */}
      {programs.length > 0 && (
        <section className="rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-flame-soft)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm min-w-0">
            <Sparkles className="h-4 w-4 text-[var(--trc-flame)] shrink-0" />
            <div>
              <span className="font-extrabold text-[var(--trc-ink)]">
                Active Subscriber Program:{" "}
              </span>
              <span className="text-[var(--trc-ink-soft)]">
                {programs[0].title} — <strong>{programs[0].prize_summary}</strong>
              </span>
            </div>
          </div>
          <Link
            href="/giveaways"
            className="trc-btn-primary inline-flex items-center justify-center rounded-xl px-4 py-2 text-xs shrink-0 whitespace-nowrap"
          >
            Enter Draw →
          </Link>
        </section>
      )}

      {/* Strict Subscribers List: ONLY Picture + TikTok Username (No Separate Profile Links) */}
      <section className="trc-sheet trc-texture-adire space-y-3 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between border-b border-[var(--trc-border)] pb-3 text-xs font-bold text-[var(--trc-ink-muted)]">
          <span>Subscriber Picture &amp; TikTok Handle</span>
          <span>Verified Subscriber</span>
        </div>

        <ul className="trc-hairline-list">
          {list.length === 0 ? (
            <EmptyState
              variant="inline"
              eyebrow="Subscribers"
              title="No verified subscribers listed yet"
              description="Official TikTok subscriber handles will appear here when verified."
            />
          ) : null}
          {list.map((sub) => {
            const handle = sub.tiktok_handle
              ? sub.tiktok_handle.startsWith("@")
                ? sub.tiktok_handle
                : `@${sub.tiktok_handle}`
              : null;

            return (
              <li
                key={sub.id}
                className="trc-hairline-item flex items-center justify-between px-1"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-full overflow-hidden border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] flex items-center justify-center text-xs font-bold text-[var(--trc-blue)] shrink-0">
                    {sub.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={sub.avatar_url}
                        alt={handle ?? "Subscriber"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (handle ?? "SU").replace("@", "").slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <span className="text-sm font-bold text-[var(--trc-ink)]">
                    {handle ?? "TikTok handle not listed"}
                  </span>
                </div>

                <span className="rounded-full bg-[var(--trc-blue)]/10 border border-[var(--trc-blue)]/30 px-2.5 py-0.5 text-[10px] font-bold text-[var(--trc-blue)]">
                  ★ Subscriber
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
    </PageFrame>
  );
}
