import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { RaffleClient } from "@/components/finance/RaffleClient";
import { filterMemberRaffleDraws } from "@/lib/finance/raffle-listing";
import type { Profile } from "@/types/database";

export const metadata = pageMetadata("/raffle");

type MemberRaffleDrawRow = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null;
  draw_at: string | null;
  seed_commit: string | null;
  seed_reveal: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  config_frozen: boolean;
  audience_scope?: "all" | "subscribers_only" | null;
};

const DRAW_COLUMNS =
  "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, gross_pool, prize_pool, config_frozen, audience_scope";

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

  const drawRows: MemberRaffleDrawRow[] = [
    ...(((scheduledDraws as MemberRaffleDrawRow[] | null) || [])),
  ];
  const presentIds = new Set(drawRows.map((d) => d.id).filter(Boolean));
  const missingHeld = [...heldTicketDrawIds].filter((id) => !presentIds.has(id));
  if (missingHeld.length > 0) {
    const { data: heldDraws } = await supabase
      .from("trc_raffle_draws")
      .select(DRAW_COLUMNS)
      .in("id", missingHeld);
    for (const row of (heldDraws as MemberRaffleDrawRow[] | null) || []) {
      drawRows.push(row);
    }
  }

  const visibleDraws = filterMemberRaffleDraws(drawRows, {
    heldTicketDrawIds,
  });

  const resultDrawIds = visibleDraws
    .filter((d) => d.status === "settled" || heldTicketDrawIds.has(d.id))
    .map((d) => d.id);

  let winners: Array<{
    draw_id: string;
    rank: number;
    payout_amount: number | string;
    winner_user_id: string;
    winner_label?: string | null;
  }> = [];

  if (resultDrawIds.length > 0) {
    const { data: resultRows } = await supabase
      .from("trc_raffle_results")
      .select("draw_id, rank, payout_amount, winner_user_id")
      .in("draw_id", resultDrawIds)
      .order("rank", { ascending: true });

    const rows =
      (resultRows as Array<{
        draw_id: string;
        rank: number;
        payout_amount: number | string;
        winner_user_id: string;
      }> | null) || [];

    const winnerIds = [...new Set(rows.map((r) => r.winner_user_id))];
    const labelById = new Map<string, string>();
    if (winnerIds.length > 0) {
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, username, display_name")
        .in("id", winnerIds);
      for (const p of (profiles as Array<{
        id: string;
        username: string;
        display_name: string;
      }> | null) || []) {
        labelById.set(p.id, p.display_name || `@${p.username}`);
      }
    }

    winners = rows.map((r) => ({
      ...r,
      winner_label: labelById.get(r.winner_user_id) ?? null,
    }));
  }

  const clientDraws = visibleDraws.map((d) => ({
    ...d,
    audience_scope:
      d.audience_scope === "subscribers_only" ? ("subscribers_only" as const) : ("all" as const),
  }));

  return (
    <PageFrame>
      <RaffleClient
        currentUser={currentUser}
        draws={clientDraws}
        loadError={error?.message ?? null}
        myTickets={myTickets}
        ordinaryBalance={ordinaryBalance}
        promotionalBalance={promotionalBalance}
        winners={winners}
      />
    </PageFrame>
  );
}
