import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Manual owner trigger for the same worker cron uses:
 * `trc_raffle_process_due_draws` (freeze due draws, then settle / refund).
 * Service-role only at the RPC grant layer; session gate is platform_owner.
 */
export async function POST(request: Request) {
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
  if (denied) return denied;

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  let limit = 20;
  const text = await request.text();
  if (text.trim()) {
    let body: { limit?: number };
    try {
      body = JSON.parse(text) as { limit?: number };
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (body.limit !== undefined) {
      if (!Number.isInteger(body.limit) || body.limit < 1 || body.limit > 100) {
        return NextResponse.json(
          { error: "limit must be an integer from 1 to 100" },
          { status: 400 }
        );
      }
      limit = body.limit;
    }
  }

  const { data, error } = await service.rpc("trc_raffle_process_due_draws", {
    p_limit: limit,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data });
}
