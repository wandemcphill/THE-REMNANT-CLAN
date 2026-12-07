import Link from "next/link";
import { Users, Gift, Sparkles } from "lucide-react";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import type { Giveaway, Profile } from "@/types/database";
import { VerificationRequestTrigger } from "@/components/auth/VerificationRequestModal";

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
      .select("id, username, tiktok_handle, avatar_url")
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
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  const list = subscribers || [];
  const programs = (subGiveaways || []) as Giveaway[];

  return (
    <PageFrame>
    <div className="space-y-6">
      {/* Header */}
      <section className="trc-card-glow rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            <Users className="h-3.5 w-3.5" /> Official TikTok Subscribers Roll
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-black text-white">
            Mumcy Imisi&apos;s Subscribers ({list.length.toLocaleString()})
          </h1>
          <p className="mt-1.5 text-xs sm:text-sm text-zinc-300">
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
            className="trc-gold-btn inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs"
          >
            <Gift className="h-4 w-4" />
            <span>Subscriber Giveaways ({programs.length})</span>
          </Link>
        </div>
      </section>

      {/* Active Subscriber-Only Programs Banner */}
      {programs.length > 0 && (
        <section className="rounded-2xl border border-rose-400/35 bg-rose-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs">
            <Sparkles className="h-4 w-4 text-amber-300 shrink-0" />
            <div>
              <span className="font-extrabold text-white">
                Active Subscriber Program:{" "}
              </span>
              <span className="text-rose-100">
                {programs[0].title} — <strong>{programs[0].prize_summary}</strong>
              </span>
            </div>
          </div>
          <Link
            href="/giveaways"
            className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-xs font-extrabold text-black"
          >
            Enter Draw →
          </Link>
        </section>
      )}

      {/* Strict Subscribers List: ONLY Picture + TikTok Username (No Separate Profile Links) */}
      <section className="trc-card rounded-2xl overflow-hidden">
        <div className="border-b border-white/10 px-5 py-3.5 flex items-center justify-between text-xs font-bold text-zinc-400">
          <span>Subscriber Picture &amp; TikTok Handle</span>
          <span>Verified Subscriber</span>
        </div>

        <div className="divide-y divide-white/5">
          {list.map((sub) => {
            const handle = sub.tiktok_handle
              ? sub.tiktok_handle.startsWith("@")
                ? sub.tiktok_handle
                : `@${sub.tiktok_handle}`
              : `@${sub.username}`;

            return (
              <div
                key={sub.id}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-white/[0.02]"
              >
                <div className="flex items-center gap-3.5">
                  <div className="h-11 w-11 rounded-full overflow-hidden border border-amber-400/50 bg-zinc-900 flex items-center justify-center text-xs font-bold text-amber-300 shrink-0">
                    {sub.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={sub.avatar_url}
                        alt={handle}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      handle.replace("@", "").slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <span className="text-sm font-bold text-white">{handle}</span>
                </div>

                <span className="rounded-full bg-amber-400/15 border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                  ★ Subscriber
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
    </PageFrame>
  );
}
