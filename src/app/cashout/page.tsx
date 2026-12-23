import { EmptyState, PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { CashoutHubClient } from "@/components/cashout/CashoutHubClient";
import type { CashoutSettings, CoinCashoutRequest, Profile } from "@/types/database";

export default async function CashoutPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: settings },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase.from("cashout_settings").select("*").eq("id", "trc").maybeSingle(),
  ]);

  let currentUser: Pick<Profile, "id" | "username" | "tiktok_handle"> | null = null;
  let myRequests: CoinCashoutRequest[] = [];
  if (user) {
    const [{ data: me }, { data: reqs }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, tiktok_handle")
        .eq("id", user.id)
        .maybeSingle(),
      supabase
        .from("coin_cashout_requests")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false }),
    ]);
    currentUser = (me as Pick<Profile, "id" | "username" | "tiktok_handle"> | null) ?? null;
    myRequests = (reqs || []) as CoinCashoutRequest[];
  }

  // Legacy TikTok desk is frozen for the TRC Coin rollout.
  // This legacy TikTok cashout desk is frozen; live totals are not shown publicly.
  const liveSettings = settings as CashoutSettings | null;
  const frozenSettings: CashoutSettings | null = liveSettings
    ? { ...liveSettings, is_desk_open: false }
    : null;

  if (!frozenSettings) {
    return (
      <PageFrame>
        <PageHeader eyebrow="Cashout" title="Cashout desk unavailable" />
        <EmptyState
          title="No live cashout settings"
          detail="The legacy TikTok coin cashout desk has no live settings configured. Use the TRC Coin wallet and marketplace for ledger-backed trading."
        />
        <p className="mt-6 text-sm">
          <a href="/wallet" className="trc-gold-btn inline-flex rounded-xl px-4 text-xs">
            Open TRC Coin wallet
          </a>
        </p>
      </PageFrame>
    );
  }

  return (
    <PageFrame>
    <CashoutHubClient
      currentUser={currentUser}
      settings={frozenSettings}
      myRequests={myRequests}
    />
    </PageFrame>
  );
}
