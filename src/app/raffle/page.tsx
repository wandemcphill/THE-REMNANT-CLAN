import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { RaffleClient } from "@/components/finance/RaffleClient";
import { RaffleSponsorContributeCard } from "@/components/finance/RaffleSponsorContributeCard";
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
  sponsorship_pool?: number | string | null;
  config_frozen: boolean;
  audience_scope?: "all" | "subscribers_only" | null;
};

const DRAW_COLUMNS =
  "id, weekday, ticket_price, winner_count, draw_time_local, status, sales_close_at, draw_at, seed_commit, seed_reveal, gross_pool, prize_pool, sponsorship_pool, config_frozen, audience_scope";

export default async function RafflePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let currentUser: Profile | null = null;
  let ordinaryBalance = 0;
  let promotionalBalance = 0;
  let canContributeSponsorship = false;
  let sponsorCompanies: Array<{
    id: string;
    company_name: string;
    slug: string;
    is_active: boolean;
  }> = [];

  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError || !me) {
      throw new Error("Unable to load your member profile for the raffle");
    }
    currentUser = me as unknown as Profile;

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

    // Check if member is eligible to sponsor a raffle draw (owner, chief mod with/without
    // intermediary permission, gifter, destiny helper, or authorised company sponsor operator)
    const role = currentUser?.role ?? "";
    const directSponsorRole =
      role === "mumcy_imisi" ||
      role === "chief_moderator" ||
      role === "gifter" ||
      Boolean(currentUser?.is_destiny_helper);

    const [{ data: opRows }, { data: permRows }] = await Promise.all([
      supabase
        .from("trc_sponsor_operators")
        .select("sponsor_id, can_spend_treasury")
        .eq("user_id", user.id)
        .eq("can_spend_treasury", true),
      supabase
        .from("trc_raffle_sponsor_permissions")
        .select("id")
        .eq("intermediary_user_id", user.id)
        .is("revoked_at", null)
        .limit(1),
    ]);

    const operatorSponsorIds = ((opRows as Array<{ sponsor_id: string }> | null) ?? []).map(
      (r) => r.sponsor_id,
    );
    canContributeSponsorship =
      directSponsorRole || operatorSponsorIds.length > 0 || (permRows?.length ?? 0) > 0;

    if (canContributeSponsorship) {
      const sponsorQuery =
        role === "mumcy_imisi" || role === "chief_moderator"
          ? supabase
              .from("trc_sponsors")
              .select("id, company_name, slug, is_active")
              .eq("is_active", true)
              .order("company_name", { ascending: true })
          : operatorSponsorIds.length > 0
            ? supabase
                .from("trc_sponsors")
                .select("id, company_name, slug, is_active")
                .in("id", operatorSponsorIds)
                .eq("is_active", true)
                .order("company_name", { ascending: true })
            : null;
      if (sponsorQuery) {
        const { data: sponsors } = await sponsorQuery;
        sponsorCompanies =
          (sponsors as Array<{
            id: string;
            company_name: string;
            slug: string;
            is_active: boolean;
          }> | null) ?? [];
      }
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

  const { data: scheduledDraws, error } = await supabase
    .from("trc_raffle_draws")
    .select(DRAW_COLUMNS)
    .not("draw_at", "is", null)
    .not("sales_close_at", "is", null)
    .order("draw_at", { ascending: true });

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

  const serverNow = new Date();
  const serverNowMs = serverNow.getTime();
  const visibleDraws = filterMemberRaffleDraws(drawRows, {
    heldTicketDrawIds,
    now: serverNow,
  }).sort((a, b) => {
    const aMs = a.draw_at ? new Date(a.draw_at).getTime() : Number.MAX_SAFE_INTEGER;
    const bMs = b.draw_at ? new Date(b.draw_at).getTime() : Number.MAX_SAFE_INTEGER;
    return aMs - bMs;
  });

  const visibleDrawIds = visibleDraws.map((d) => d.id);
  const leadSponsorsByDraw: Record<string, string[]> = {};
  if (visibleDrawIds.length > 0) {
    const { data: sponsorRows } = await supabase
      .from("trc_raffle_sponsorships")
      .select("raffle_draw_id, sponsor_id, sponsor_profile_id, public_anonymous, is_lead, amount")
      .in("raffle_draw_id", visibleDrawIds)
      .eq("public_anonymous", false)
      .order("amount", { ascending: false });

    const typedRows =
      (sponsorRows as Array<{
        raffle_draw_id: string;
        sponsor_id: string | null;
        sponsor_profile_id: string | null;
        is_lead: boolean;
      }> | null) ?? [];

    const companyIds = [...new Set(typedRows.map((r) => r.sponsor_id).filter(Boolean) as string[])];
    const profileIds = [
      ...new Set(typedRows.map((r) => r.sponsor_profile_id).filter(Boolean) as string[]),
    ];

    const nameByCompany = new Map<string, string>();
    const nameByProfile = new Map<string, string>();

    const [compRes, profRes] = await Promise.all([
      companyIds.length > 0
        ? supabase.from("trc_sponsors").select("id, company_name").in("id", companyIds)
        : Promise.resolve({ data: [] as Array<{ id: string; company_name: string }> }),
      profileIds.length > 0
        ? supabase
            .from("profiles")
            .select("id, display_name, username")
            .in("id", profileIds)
        : Promise.resolve({
            data: [] as Array<{ id: string; display_name: string; username: string }>,
          }),
    ]);

    for (const c of (compRes.data as Array<{ id: string; company_name: string }> | null) ?? []) {
      nameByCompany.set(c.id, c.company_name);
    }
    for (const p of
      (profRes.data as Array<{ id: string; display_name: string; username: string }> | null) ??
      []) {
      nameByProfile.set(p.id, p.display_name || `@${p.username}`);
    }

    for (const row of typedRows) {
      const label = row.sponsor_id
        ? nameByCompany.get(row.sponsor_id)
        : row.sponsor_profile_id
          ? nameByProfile.get(row.sponsor_profile_id)
          : null;
      if (!label) continue;
      const list = (leadSponsorsByDraw[row.raffle_draw_id] ??= []);
      if (!list.includes(label) && list.length < 3) {
        list.push(label);
      }
    }
  }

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
    lead_sponsors: leadSponsorsByDraw[d.id] ?? [],
  }));

  return (
    <PageFrame>
      <section className="mb-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3 rounded-2xl border border-[#FF5A36]/30 bg-gradient-to-r from-[#1D1227] via-[#0E1630] to-[#0A1228] p-4 text-xs">
        <div>
          <p className="font-extrabold text-[#FF8568]">Paid Weekday Draws (18+)</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Enter with Ordinary TRC, Promotional TRC, or a mix — capped at 10 tickets per draw.
          </p>
        </div>
        <div>
          <p className="font-extrabold text-[#F5C542]">Commit-Reveal Transparency</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Seed hashes publish before ticket sales open and reveal after server settlement.
          </p>
        </div>
        <div>
          <p className="font-extrabold text-[#2CEAA3]">Withdrawable Prize Payouts</p>
          <p className="mt-0.5 text-[11px] text-[var(--trc-ink-muted)]">
            Settled prizes credit Withdrawable Prize TRC. Free drops stay separate on /giveaways.
          </p>
        </div>
      </section>
      <RaffleClient
        currentUser={currentUser}
        draws={clientDraws}
        loadError={error?.message ?? null}
        myTickets={myTickets}
        ordinaryBalance={ordinaryBalance}
        promotionalBalance={promotionalBalance}
        winners={winners}
        serverNowMs={serverNowMs}
      />
      {canContributeSponsorship ? (
        <div className="mt-6">
          <RaffleSponsorContributeCard
            draws={clientDraws.map((d) => ({
              id: d.id,
              weekday: d.weekday,
              ticket_price: d.ticket_price,
              status: d.status,
              sales_close_at: d.sales_close_at,
            }))}
            sponsors={sponsorCompanies}
          />
        </div>
      ) : null}
    </PageFrame>
  );
}
