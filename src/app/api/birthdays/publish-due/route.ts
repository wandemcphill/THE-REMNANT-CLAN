import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import {
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Idempotent Africa/Lagos birthday post publisher.
 * Authenticated via TRC_FINANCE_WORKER_SECRET or staff (moderator / clan_admin).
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
      ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
      : { data: null };

    const denied = denyUnlessPrivilege(
      { userId: user?.id ?? null, role: (me as Profile | null)?.role },
      "clan_staff",
      {
        unauth: "Sign in required",
        forbid: "Moderator, Clan Admin, or worker secret required",
      }
    );
    if (denied) return denied;
  }

  const db = createServiceRoleClient();
  if (!db) {
    return NextResponse.json(
      { error: "Service role client unavailable" },
      { status: 503 }
    );
  }

  const { data, error } = await db.rpc("trc_publish_due_birthday_posts", {
    p_now: new Date().toISOString(),
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, result: data });
}
