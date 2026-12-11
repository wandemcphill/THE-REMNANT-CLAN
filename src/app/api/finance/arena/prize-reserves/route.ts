import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

async function requireOwner() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: me } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };
  const denied = denyUnlessPrivilege(
    { userId: user?.id ?? null, role: (me as Profile | null)?.role },
    "platform_owner",
    { unauth: "Sign in required", forbid: "Owner only" }
  );
  return { denied, service: createServiceRoleClient() };
}

/**
 * Owner-only Arena prize reserve & ad-revenue settlement workspace:
 * - GET lists recent ad revenue settlements + open Arena matches + available funding accounts.
 * - POST supports reconciling verified cash settlements (`reconcile_settlement`) and
 *   reserving TRC into `platform:trc_coin:ad_prize_reserve` (`reserve_prize`).
 */
export async function GET() {
  const { denied, service } = await requireOwner();
  if (denied) return denied;
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const [settlementsRes, matchesRes, accountsRes] = await Promise.all([
    service
      .from("trc_ad_revenue_settlements")
      .select(
        "id, sponsor_id, ad_campaign_id, external_reference, currency, projected_ngn, reconciled_ngn, status, reconciled_at, notes, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(50),
    service
      .from("trc_arena_matches")
      .select("id, game_type, status, round, created_at")
      .in("status", ["scheduled", "live"])
      .order("created_at", { ascending: false })
      .limit(50),
    service
      .from("trc_coin_accounts")
      .select("code, account_kind")
      .in("account_kind", ["treasury", "company", "platform_fee"])
      .eq("is_active", true)
      .order("code", { ascending: true })
      .limit(40),
  ]);

  if (settlementsRes.error) {
    return NextResponse.json({ error: settlementsRes.error.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    settlements: settlementsRes.data ?? [],
    openMatches: matchesRes.error ? [] : (matchesRes.data ?? []),
    sourceAccounts: accountsRes.error ? [] : (accountsRes.data ?? []),
  });
}

export async function POST(request: Request) {
  const { denied, service } = await requireOwner();
  if (denied) return denied;
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  let body: {
    action?: "reconcile_settlement" | "reserve_prize";
    settlementId?: string;
    reconciledNgn?: number;
    externalReference?: string;
    notes?: string;
    arenaMatchId?: string;
    requiredPrizeTrc?: number;
    amountTrc?: number;
    sourceAccountCode?: string;
    eventId?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (body.action === "reconcile_settlement") {
    const settlementId = body.settlementId?.trim();
    const reconciledNgn = Number(body.reconciledNgn ?? 0);
    if (!settlementId || !(reconciledNgn > 0) || !Number.isFinite(reconciledNgn)) {
      return NextResponse.json(
        { error: "settlementId and positive reconciledNgn are required" },
        { status: 400 }
      );
    }
    const { data, error } = await service.rpc("trc_ad_revenue_settlement_reconcile", {
      p_payload: {
        settlement_id: settlementId,
        reconciled_ngn: reconciledNgn,
        external_reference: body.externalReference?.trim() || null,
        notes: body.notes?.trim() || null,
      },
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, action: "reconcile_settlement", result: data });
  }

  if (body.action === "reserve_prize") {
    const arenaMatchId = body.arenaMatchId?.trim();
    const settlementId = body.settlementId?.trim();
    const requiredPrizeTrc = Number(body.requiredPrizeTrc ?? 0);
    const amountTrc = Number(body.amountTrc ?? requiredPrizeTrc);
    const sourceAccountCode =
      body.sourceAccountCode?.trim() || "platform:trc_coin:treasury";
    if (
      !arenaMatchId ||
      !settlementId ||
      !(requiredPrizeTrc > 0) ||
      !(amountTrc >= requiredPrizeTrc)
    ) {
      return NextResponse.json(
        { error: "arenaMatchId, settlementId, and positive requiredPrizeTrc are required" },
        { status: 400 }
      );
    }
    const { data, error } = await service.rpc("trc_arena_reserve_prize", {
      p_payload: {
        arena_match_id: arenaMatchId,
        settlement_id: settlementId,
        required_prize_trc: requiredPrizeTrc,
        amount_trc: amountTrc,
        source_account_code: sourceAccountCode,
        event_id: body.eventId?.trim() || arenaMatchId,
      },
    });
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    return NextResponse.json({ ok: true, action: "reserve_prize", result: data });
  }

  return NextResponse.json(
    { error: "action must be reconcile_settlement or reserve_prize" },
    { status: 400 }
  );
}
