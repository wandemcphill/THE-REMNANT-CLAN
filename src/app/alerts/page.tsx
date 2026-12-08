import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { CheckCircle2, BellOff } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { SubtleAudiencePrompt } from "@/components/crm/SubtleAudiencePrompt";
import type { MemberAudienceCrm } from "@/types/database";

export default async function AlertsOptInOutPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; channel?: string }>;
}) {
  const { token, channel } = await searchParams;
  const supabase = await createClient();

  let tokenOptOutDone = false;
  if (token) {
    const { data } = await supabase.rpc("opt_out_audience_alerts", {
      p_token: token,
      p_channel: channel || "all",
    });
    tokenOptOutDone = Boolean(data?.opted_out);
  }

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
        <div className="trc-card-glow rounded-3xl p-6 text-center space-y-2">
          {tokenOptOutDone ? (
            <>
              <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
              <h1 className="font-display text-xl font-bold text-white">
                You Have Been Unsubscribed
              </h1>
              <p className="text-xs text-zinc-300">
                Your 1-click opt-out was processed immediately. You will no longer receive automated LIVE alerts on that channel unless you opt back in below.
              </p>
            </>
          ) : (
            <>
              <BellOff className="h-8 w-8 text-amber-300 mx-auto" />
              <h1 className="font-display text-xl font-bold text-white">
                Manage Your TRC Show Alerts
              </h1>
              <p className="text-xs text-zinc-300">
                Sign in below to customize or opt out of WhatsApp and Email alerts anytime.
              </p>
            </>
          )}
        </div>
      )}

      {user ? (
        <SubtleAudiencePrompt existingCrm={existingCrm} alwaysExpanded />
      ) : (
        <div className="trc-card rounded-3xl p-6 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-white">
            Want Direct WhatsApp &amp; Email Links When Mumcy Imisi Goes LIVE?
          </h2>
          <p className="text-xs text-zinc-300">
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
