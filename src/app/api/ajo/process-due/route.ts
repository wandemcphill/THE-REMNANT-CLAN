import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import {
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import { runAjoCollectionSweep } from "@/lib/ajo/worker";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";
import { jsonOk, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Scheduled server worker entry for Ajo due contributions & grace/default sweeps.
 * Strictly gated by `TRC_FINANCE_WORKER_SECRET` OR authenticated `clan_admin` (Mumcy Imisi / Chief Mod).
 * Never requires an open browser session. Safe to run repeatedly (idempotent ledger keys).
 */
export async function POST(request: Request) {
  const authorizedWorker = financeWorkerSecretMatches(
    pickFinanceWorkerSecretHeader(request.headers)
  );

  if (!authorizedWorker) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: me } = user
      ? await supabase
          .from("profiles")
          .select("role")
          .eq("id", user.id)
          .maybeSingle()
      : { data: null };

    const denied = denyUnlessPrivilege(
      { userId: user?.id ?? null, role: (me as Profile | null)?.role },
      "clan_admin",
      {
        unauth: "Sign in required",
        forbid: "Clan admin or worker secret required",
      }
    );
    if (denied) return denied;
  }

  try {
    assertAjoFeatureEnabled();
    const summary = await runAjoCollectionSweep(getAjoService(), {
      triggerSource: authorizedWorker ? "cron_worker" : "admin_manual",
    });
    return jsonOk({ ok: true, summary });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
