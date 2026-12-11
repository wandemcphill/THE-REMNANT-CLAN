import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { RaffleClient } from "@/components/finance/RaffleClient";
import { filterMemberRaffleDraws } from "@/lib/finance/raffle-listing";
import type { Profile } from "@/types/database";

export const metadata = pageMetadata("/raffle");

const DRAW_COLUMNS =
  "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, gross_pool, prize_pool, config_frozen, audience_scope";

export default async function RafflePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentUser: Profile | null = null;
  let ordinaryBalance = 0;
  let promotionalBalance = 0;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;

    const { data: wallet } = await supabase.rpc("trc_coin_wallet_summary");
    if (wallet && typeof wallet === "object") {
      const classifications = (
        wallet as {
          classifications?: { ordinary?: number; promotional?: number };
        }
      ).classifications;
      ordinaryBalance = Number(classifications?.ordinary ?? 0);
      promotionalBalance = Number(classifications?.promotional ?? 0);
    }
  }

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
  const heldTicketDrawIds = new Set(myTickets.map((t) => t.draw_id));

  // Incomplete 20261205 seed rows have null draw_at / sales_close_at. Prefer
  // complete schedules from PostgREST, then pull any held draws that were
  // excluded so ticket history still renders.
  const { data: scheduledDraws, error } = await supabase
    .from("trc_raffle_draws")
    .select(DRAW_COLUMNS)
    .not("draw_at", "is", null)
    .not("sales_close_at", "is", null)
    .order("weekday", { ascending: true });

  const drawRows = [...((scheduledDraws as never[]) || [])];
  const presentIds = new Set(
    drawRows.map((d) => (d as { id: string }).id).filter(Boolean)
  );
  const missingHeld = [...heldTicketDrawIds].filter((id) => !presentIds.has(id));
  if (missingHeld.length > 0) {
    const { data: heldDraws } = await supabase
      .from("trc_raffle_draws")
      .select(DRAW_COLUMNS)
      .in("id", missingHeld);
    for (const row of (heldDraws as never[]) || []) {
      drawRows.push(row);
    }
  }

  const visibleDraws = filterMemberRaffleDraws(drawRows, {
    heldTicketDrawIds,
  });

  return (
    <PageFrame>
      <RaffleClient
        currentUser={currentUser}
        draws={visibleDraws}
        loadError={error?.message ?? null}
        myTickets={myTickets}
        ordinaryBalance={ordinaryBalance}
        promotionalBalance={promotionalBalance}
      />
    </PageFrame>
  );
}
