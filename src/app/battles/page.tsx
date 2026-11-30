import { createClient } from "@/lib/supabase/server";
import { BattlesArenaClient } from "@/components/battles/BattlesArenaClient";
import type { BoxCategory, BoxEvent, Profile } from "@/types/database";

export default async function BattlesPage() {
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: categories },
    { data: events },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("box_categories")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true }),
    supabase
      .from("box_events")
      .select("*, category:box_categories(*), applications:box_applications(*)")
      .is("affiliate_id", null)
      .order("starts_at", { ascending: true }),
  ]);

  let currentUser: Profile | null = null;
  let myAppliedEventIds: string[] = [];
  const myVotesByEvent: Record<string, string> = {};

  if (user) {
    const [{ data: me }, { data: myApps }, { data: myVotes }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase.from("box_applications").select("event_id").eq("user_id", user.id),
      supabase
        .from("box_votes")
        .select("event_id, application_id")
        .eq("voter_id", user.id),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myAppliedEventIds = (myApps || []).map((a) => a.event_id);
    for (const v of myVotes || []) {
      myVotesByEvent[v.event_id] = v.application_id;
    }
  }

  return (
    <BattlesArenaClient
      currentUser={currentUser}
      categories={(categories || []) as BoxCategory[]}
      events={(events || []) as BoxEvent[]}
      myAppliedEventIds={myAppliedEventIds}
      myVotesByEvent={myVotesByEvent}
    />
  );
}
