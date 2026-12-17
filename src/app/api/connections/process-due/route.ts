import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { financeWorkerSecretMatches, pickFinanceWorkerSecretHeader } from "@/lib/finance/worker-auth";
import { ensureSeeded, getConnectionsDeps, unavailable } from "@/lib/connections/runtime";
import { runWorker } from "@/lib/connections/services/watch";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Worker/cron entry for Blueprint Watch and housekeeping: claims due jobs (FOR UPDATE SKIP LOCKED), runs profile
 * events, Blueprint evaluations, digests, reconciliation and request expiry, with retry/backoff and a dead-letter state.
 * Clan admins or the worker secret only. Safe to over-run: every step is idempotent.
 */
export async function POST(request: Request) {
  const authorised = financeWorkerSecretMatches(pickFinanceWorkerSecretHeader(request.headers));
  if (!authorised) {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: me } = user ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle() : { data: null };
    const denied = denyUnlessPrivilege({ userId: user?.id ?? null, role: (me as Profile | null)?.role }, "clan_admin", {
      unauth: "Sign in required",
      forbid: "Clan admin or worker secret required",
    });
    if (denied) return denied;
  }
  try {
    const deps = getConnectionsDeps({ admin: true });
    await ensureSeeded(deps);
    const limit = Math.max(1, Math.min(200, Number(new URL(request.url).searchParams.get("limit")) || 50));
    return NextResponse.json({ ok: true, ...(await runWorker(deps, limit)) });
  } catch (err) {
    return unavailable(err);
  }
}
