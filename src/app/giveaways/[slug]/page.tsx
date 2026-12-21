import { notFound } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { SponsoredGiveawaysSection } from "@/components/giveaways/SponsoredGiveawaysSection";
import type { Profile } from "@/types/database";

export default async function SponsoredGiveawayDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const supabase = await createClient();
  const db = supabase as any;
  const { data: { user } } = await supabase.auth.getUser();
  let { data: giveaway } = await db.from("trc_sponsored_giveaway_public").select("*").eq("slug", slug).maybeSingle();
  if (!giveaway && user) {
    const privateResult = await db.from("trc_sponsored_giveaway_owner").select("*").eq("slug", slug).maybeSingle();
    giveaway = privateResult.data;
  }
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
  const [{ data: winners }, { data: leaderboard }] = await Promise.all([
    db.from("trc_sponsored_giveaway_public_winners").select("*").eq("giveaway_id", giveaway.id).order("winner_number"),
    db.from("trc_giveaway_gifter_leaderboard").select("*").limit(20),
  ]);
  return <PageFrame><SponsoredGiveawaysSection currentUser={currentUser} giveaways={[giveaway]} entries={entries} winners={winners || []} leaderboard={leaderboard || []}/></PageFrame>;
}
