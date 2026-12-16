import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { financeWorkerSecretMatches, pickFinanceWorkerSecretHeader } from "@/lib/finance/worker-auth";
import { getLudoRuntime, runLudoSweep, unavailable } from "@/lib/ludo/http";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Worker/cron entry: auto-plays expired turns, forfeits disconnected seats, expires lobbies and queue tickets,
 * launches and advances tournaments, and retries unsettled fee/theme postings. Clan admins or the finance worker secret only.
 */
export async function POST(request: Request) {
  let authorised = financeWorkerSecretMatches(pickFinanceWorkerSecretHeader(request.headers));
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
    authorised = true;
  }
  try {
    const rt = getLudoRuntime();
    return NextResponse.json({ ok: true, ...(await runLudoSweep(rt)) });
  } catch (err) {
    return unavailable(err);
  }
}
