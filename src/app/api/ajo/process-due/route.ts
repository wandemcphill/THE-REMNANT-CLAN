import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import {
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";
import { assertAjoFeatureEnabled } from "@/lib/ajo/config";
import { getAjoService } from "@/lib/ajo/runtime";
import {
  runAjoCollectionSweep,
  runAjoPayoutReleaseSweep,
} from "@/lib/ajo/worker";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Scheduled server worker entry for Ajo due contributions AND advisory-locked
 * Africa/Lagos [00:00, 03:00) payout release sweeps.
 *
 * Strictly gated by `TRC_FINANCE_WORKER_SECRET` OR authenticated `clan_admin`.
 * Keeps contribution collection and payout release metrics completely separate.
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
    const body = await readJsonBody(request);
    const mode =
      body.mode === "collection" || body.mode === "payouts" ? body.mode : "all";
    const allowLateRecovery =
      !authorizedWorker && Boolean(body.allowLateRecovery);
    const lateRecoveryReason =
      typeof body.lateRecoveryReason === "string"
        ? body.lateRecoveryReason.trim().slice(0, 240)
        : undefined;

    const triggerSource = authorizedWorker ? "cron_worker" : "admin_manual";
    const service = getAjoService();

    const collectionSummary =
      mode === "payouts"
        ? null
        : await runAjoCollectionSweep(service, { triggerSource });

    const payoutSummary =
      mode === "collection"
        ? null
        : await runAjoPayoutReleaseSweep(service, {
            triggerSource,
            allowLateRecovery,
            lateRecoveryReason,
          });

    return jsonOk({
      ok: true,
      summary: collectionSummary ?? payoutSummary,
      collectionSummary,
      payoutSummary,
    });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
