import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { ActiveGiveawaysClient } from "@/components/giveaways/ActiveGiveawaysClient";
import { pageMetadata } from "@/lib/seo";
import type { Profile } from "@/types/database";

export const metadata = pageMetadata("/active-giveaways");
export const dynamic = "force-dynamic";

export default async function ActiveGiveawaysPage() {
  const supabase = await createClient();
  const db = supabase as any;
  const { data: { user } } = await supabase.auth.getUser();

  const [{ data: freeRows }, { data: paidRows }, { data: profile }] = await Promise.all([
    db.from("trc_sponsored_giveaway_public").select("id,slug,title,description,sponsor_name,prize_pool,winner_count,prize_per_winner,status,draw_at,entries_count,sponsor_image_url").eq("status", "open").order("draw_at", { ascending: true }),
    db.from("trc_platform_sponsored_raffles").select("id,slug,title,description,prize_pool,winner_count,prize_per_winner,entry_fee,status,draw_at,entries_count").eq("status", "open").order("draw_at", { ascending: true }),
    user ? supabase.rpc("trc_get_my_profile") : Promise.resolve({ data: null }),
  ]);

  let freeEntryIds: string[] = [];
  let paidEntryIds: string[] = [];
  if (user) {
    const [{ data: freeEntries }, { data: paidEntries }] = await Promise.all([
      db.from("trc_sponsored_giveaway_entries").select("giveaway_id").eq("user_id", user.id),
      db.from("trc_platform_sponsored_raffle_entries").select("raffle_id").eq("user_id", user.id),
    ]);
    freeEntryIds = (freeEntries || []).map((row: { giveaway_id: string }) => row.giveaway_id);
    paidEntryIds = (paidEntries || []).map((row: { raffle_id: string }) => row.raffle_id);
  }

  return (
    <PageFrame>
      <ActiveGiveawaysClient
        currentUser={(profile as unknown as Profile | null) ?? null}
        freeGiveaways={(freeRows || []) as never[]}
        paidRaffles={(paidRows || []) as never[]}
        freeEntryIds={freeEntryIds}
        paidEntryIds={paidEntryIds}
      />
    </PageFrame>
  );
}
