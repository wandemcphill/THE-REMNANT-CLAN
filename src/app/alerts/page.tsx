import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { SubtleAudiencePrompt } from "@/components/crm/SubtleAudiencePrompt";
import { AlertsTokenOptOutCard } from "@/components/crm/AlertsTokenOptOutCard";
import type { MemberAudienceCrm } from "@/types/database";

export default async function AlertsOptInOutPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; channel?: string }>;
}) {
  const { token, channel } = await searchParams;
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let existingCrm: MemberAudienceCrm | null = null;
  if (user) {
    const { data } = await supabase
      .from("member_audience_crm")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();
    existingCrm = (data as MemberAudienceCrm | null) ?? null;
  }

  return (
    <PageFrame width="read">
      {token && (
        <AlertsTokenOptOutCard token={token} channel={channel || "all"} />
      )}

      {user ? (
        <SubtleAudiencePrompt existingCrm={existingCrm} alwaysExpanded />
      ) : (
        <div className="trc-card rounded-3xl p-6 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">
            Want Direct WhatsApp &amp; Email Links When Mumcy Imisi Goes LIVE?
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Sign in or create a free TRC account to opt in or opt out of automated LIVE notifications anytime.
          </p>
          <Link
            href="/auth"
            className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-5 py-2.5 text-xs"
          >
            Sign In / Register Free
          </Link>
        </div>
      )}
    </PageFrame>
  );
}
