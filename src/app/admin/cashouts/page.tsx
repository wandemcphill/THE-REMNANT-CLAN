import { PageFrame } from "@/components/layout/PageChrome";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CashoutDeskAdminClient } from "@/components/cashout/CashoutDeskAdminClient";
import type { CashoutSettings, CoinCashoutRequest, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

export default async function AdminCashoutsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/auth?next=/admin/cashouts&mode=login");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) redirect("/");

  const [{ data: settings }, { data: reqs }] = await Promise.all([
    supabase.from("cashout_settings").select("*").eq("id", "trc").single(),
    supabase
      .from("coin_cashout_requests")
      .select("*, requester:profiles!coin_cashout_requests_user_id_fkey(username, display_name, avatar_url)")
      .order("created_at", { ascending: false }),
  ]);

  return (
    
    <PageFrame>
    <CashoutDeskAdminClient
      settings={settings as CashoutSettings}
      requests={(reqs || []) as CoinCashoutRequest[]}
      viewerRole={(me as Profile).role}
    />
    </PageFrame>
  );
}
