import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { getAdminBoardRuntime } from "@/lib/board-games/http";
import { financeWorkerSecretMatches, pickFinanceWorkerSecretHeader } from "@/lib/finance/worker-auth";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Worker/cron entry: settles turn/match timeouts, abandons stale rooms, expires queue tickets/rooms,
 * and retries pending ledger settlements (all idempotent).
 * Authorized via x-trc-worker-secret or signed-in clan_admin session.
 */
export async function POST(request: Request) {
  const authorised = financeWorkerSecretMatches(pickFinanceWorkerSecretHeader(request.headers));
  if (!authorised) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: me } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
    const denied = denyUnlessPrivilege({ userId: user?.id ?? null, role: (me as Profile | null)?.role }, "clan_admin", {
      unauth: "Sign in required",
      forbid: "Clan admin or worker secret required",
    });
    if (denied) return denied;
  }
  try {
    const rt = getAdminBoardRuntime();
    const board = await rt.games.processDue();
    const tournaments = await rt.tournaments?.processDue();
    return NextResponse.json({ ok: true, ...board, tournaments: tournaments ?? null });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Board games runtime unavailable" },
      { status: 503 },
    );
  }
}
