import { notFound } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { SponsoredGiveawaysSection } from "@/components/giveaways/SponsoredGiveawaysSection";
import type { Profile } from "@/types/database";

export default async function SponsoredGiveawayDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const db = supabase as any;
  const [{ data: { user } }, { data: giveaway }] = await Promise.all([
    supabase.auth.getUser(),
    db.from("trc_sponsored_giveaways").select("*").eq("slug", slug).maybeSingle(),
  ]);
  if (!giveaway) notFound();

  let currentUser: Profile | null = null;
  let entries: { giveaway_id: string; user_id: string }[] = [];
  if (user) {
    const [{ data: profile }, { data: ownEntries }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      db.from("trc_sponsored_giveaway_entries").select("giveaway_id,user_id").eq("giveaway_id", giveaway.id).eq("user_id", user.id),
    ]);
    currentUser = (profile as Profile | null) ?? null;
    entries = ownEntries || [];
  }
  const { data: winners } = await db.from("trc_sponsored_giveaway_winners").select("giveaway_id,user_id,winner_number,prize_amount,selected_at,profile:profiles(seal_serial_code,username,display_name)").eq("giveaway_id", giveaway.id).order("winner_number");
  return <PageFrame><SponsoredGiveawaysSection currentUser={currentUser} giveaways={[giveaway]} entries={entries} winners={winners || []}/></PageFrame>;
}
