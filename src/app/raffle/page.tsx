import { createClient } from "@/lib/supabase/server";
import { RaffleClient } from "@/components/finance/RaffleClient";
import type { Profile } from "@/types/database";

export default async function RafflePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  const { data: draws, error } = await supabase
    .from("trc_raffle_draws")
    .select("*")
    .order("weekday", { ascending: true });

  let myTickets: Array<{ draw_id: string; count: number }> = [];
  if (user) {
    const { data: tickets } = await supabase
      .from("trc_raffle_tickets")
      .select("draw_id")
      .eq("user_id", user.id);
    const map = new Map<string, number>();
    for (const t of tickets || []) {
      map.set(t.draw_id, (map.get(t.draw_id) || 0) + 1);
    }
    myTickets = [...map.entries()].map(([draw_id, count]) => ({ draw_id, count }));
  }

  return (
    <RaffleClient
      currentUser={currentUser}
      draws={(draws as never[]) || []}
      loadError={error?.message ?? null}
      myTickets={myTickets}
    />
  );
}
