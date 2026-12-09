import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { GiveawaysClient } from "@/components/giveaways/GiveawaysClient";
import type { Giveaway, Profile, RechargePin } from "@/types/database";

export default async function GiveawaysPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: giveaways },
    { data: winners },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("giveaways")
      .select("*")
      .order("status", { ascending: true })
      .order("ends_at", { ascending: true }),
    supabase
      .from("giveaway_entries")
      .select("id, giveaway_id, created_at, user:profiles(username, display_name)")
      .eq("is_winner", true)
      .order("created_at", { ascending: false })
      .limit(9),
  ]);

  let currentUser: Profile | null = null;
  let myEnteredIds: string[] = [];
  let myWonPins: RechargePin[] = [];

  if (user) {
    const [{ data: me }, { data: myEntries }, { data: pins }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("giveaway_entries")
        .select("giveaway_id")
        .eq("user_id", user.id),
      supabase
        .from("recharge_pins")
        .select("*")
        .eq("winner_user_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myEnteredIds = (myEntries || []).map((e) => e.giveaway_id);
    myWonPins = (pins || []) as RechargePin[];
  }

  return (
    
    <PageFrame>
    <GiveawaysClient
      currentUser={currentUser}
      giveaways={(giveaways || []) as Giveaway[]}
      myEnteredIds={myEnteredIds}
      myWonPins={myWonPins}
      recentWinners={(winners || []) as never[]}
    />
    </PageFrame>
  );
}
