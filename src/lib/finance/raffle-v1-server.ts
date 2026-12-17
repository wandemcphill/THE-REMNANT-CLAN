import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  toV1AuthSessionDto,
  toV1BalancesDto,
  toV1BroadcastOutcomeDto,
  toV1DrawDto,
  toV1MyTicketsDto,
  toV1PurchaseResultDto,
  toV1VerificationDto,
  type TrcRaffleDrawRow,
  type TrcRaffleResultRow,
} from "@/lib/finance/raffle-v1-api";
import { filterMemberRaffleDraws } from "@/lib/finance/raffle-listing";
import type { Profile } from "@/types/database";

const DRAW_COLUMNS =
  "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, snapshot_hash, gross_pool, prize_pool, sponsorship_pool, config_frozen, audience_scope";

export async function requireV1User() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Sign in required", isMock: false }, { status: 401 }),
      supabase,
      user: null,
      profile: null,
    };
  }
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, username, display_name, role")
    .eq("id", user.id)
    .maybeSingle();
  return {
    error: null,
    supabase,
    user,
    profile: (profile as Pick<
      Profile,
      "id" | "username" | "display_name" | "role"
    > | null) ?? null,
  };
}

export async function loadWalletBalances(
  supabase: Awaited<ReturnType<typeof createClient>>,
) {
  const { data: wallet } = await supabase.rpc("trc_coin_wallet_summary");
  let ordinary = 0;
  let promotional = 0;
  if (wallet && typeof wallet === "object") {
    const classifications = (
      wallet as {
        classifications?: { ordinary?: number; promotional?: number };
      }
    ).classifications;
    ordinary = Number(classifications?.ordinary ?? 0);
    promotional = Number(classifications?.promotional ?? 0);
  }
  return { ordinary, promotional };
}

export async function loadMemberDraws(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string | null,
) {
  const { data: draws, error } = await supabase
    .from("trc_raffle_draws")
    .select(DRAW_COLUMNS)
    .order("draw_at", { ascending: true });
  if (error) throw new Error(error.message);

  let held = new Set<string>();
  if (userId) {
    const { data: tickets } = await supabase
      .from("trc_raffle_tickets")
      .select("draw_id")
      .eq("user_id", userId);
    held = new Set((tickets ?? []).map((t) => String((t as { draw_id: string }).draw_id)));
  }

  const rows = (draws ?? []) as TrcRaffleDrawRow[];
  return filterMemberRaffleDraws(rows, { heldTicketDrawIds: held });
}

export async function loadDrawById(
  supabase: Awaited<ReturnType<typeof createClient>>,
  drawId: string,
): Promise<TrcRaffleDrawRow | null> {
  const { data, error } = await supabase
    .from("trc_raffle_draws")
    .select(DRAW_COLUMNS)
    .eq("id", drawId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as TrcRaffleDrawRow | null) ?? null;
}

export async function ticketCountForDraw(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  drawId: string,
): Promise<number> {
  const { count } = await supabase
    .from("trc_raffle_tickets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("draw_id", drawId);
  return count ?? 0;
}

export async function loadResultsForDraw(
  supabase: Awaited<ReturnType<typeof createClient>>,
  drawId: string,
): Promise<TrcRaffleResultRow[]> {
  const { data, error } = await supabase
    .from("trc_raffle_results")
    .select("draw_id, rank, payout_amount, winner_user_id")
    .eq("draw_id", drawId)
    .order("rank", { ascending: true });
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as Array<{
    draw_id: string;
    rank: number;
    payout_amount: number | string;
    winner_user_id: string;
  }>;
  const userIds = [...new Set(rows.map((r) => r.winner_user_id))];
  const labels = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name, username")
      .in("id", userIds);
    for (const p of profiles ?? []) {
      const row = p as {
        id: string;
        display_name?: string | null;
        username?: string | null;
      };
      labels.set(row.id, row.display_name || row.username || "Member");
    }
  }

  return rows.map((r) => ({
    ...r,
    winner_label: labels.get(r.winner_user_id) ?? null,
  }));
}

export {
  toV1AuthSessionDto,
  toV1BalancesDto,
  toV1BroadcastOutcomeDto,
  toV1DrawDto,
  toV1MyTicketsDto,
  toV1PurchaseResultDto,
  toV1VerificationDto,
};
