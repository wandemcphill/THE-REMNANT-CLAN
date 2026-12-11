import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { DailyClaimClient } from "@/components/finance/DailyClaimClient";
import type { Profile } from "@/types/database";

export default async function DailyClaimPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/wallet/claim");

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const { data: status } = await supabase.rpc("trc_daily_claim_status");

  return (
    <PageFrame>
      <DailyClaimClient
        currentUser={(profile as Profile | null) ?? null}
        initialStatus={status as {
          claim_day: string;
          timezone: string;
          available: boolean;
          claimed: boolean;
          amount: number;
        } | null}
      />
    </PageFrame>
  );
}
