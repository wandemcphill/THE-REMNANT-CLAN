import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { financeWorkerSecretMatches, pickFinanceWorkerSecretHeader } from "@/lib/finance/worker-auth";
import { getRuntimeTournamentService, withService } from "@/lib/property-tycoon/http";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Worker/cron entry: ticks live matches, expires stale lobbies (with refunds) and retries
 * unsettled real-value completions. Clan admins or TRC_FINANCE_WORKER_SECRET only.
 */
export async function POST(request: Request) {
  let authorised = financeWorkerSecretMatches(pickFinanceWorkerSecretHeader(request.headers));
  if (!authorised) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: me } = user
      ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
      : { data: null };
    const denied = denyUnlessPrivilege({ userId: user?.id ?? null, role: (me as Profile | null)?.role }, "clan_admin", {
      unauth: "Sign in required",
      forbid: "Clan admin or worker secret required",
    });
    if (denied) return denied;
    authorised = true;
  }
  return withService(async (svc) => {
    const rooms = await svc.processDue();
    const tournaments = await getRuntimeTournamentService().tick();
    return NextResponse.json({ ok: true, ...rooms, tournaments });
  });
}