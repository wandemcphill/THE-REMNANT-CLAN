import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { financeWorkerSecretMatches, pickFinanceWorkerSecretHeader } from "@/lib/finance/worker-auth";
import { getAdminWhotRuntime, runWhotSweep, unavailable } from "@/lib/whot/http";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Worker/cron entry: auto-plays expired turns, forfeits disconnected seats, expires queue tickets and lobbies,
 * launches/advances tournaments, and retries unsettled payouts and refunds (all idempotent).
 * Clan admins or the finance worker secret only.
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
    const rt = getAdminWhotRuntime();
    return NextResponse.json({ ok: true, ...(await runWhotSweep(rt)) });
  } catch (err) {
    return unavailable(err);
  }
}
