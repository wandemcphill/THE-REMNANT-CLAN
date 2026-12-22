import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import {
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";
import { recoverStaleWholesaleOrders } from "@/lib/finance/wholesale";
import { recoverStaleDirectMemberPurchaseOrders } from "@/lib/finance/member-purchase";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Releases stale unpaid wholesale and direct-member checkout reservations.
 * Authorised for platform owner sessions or TRC_FINANCE_WORKER_SECRET callers.
 */
export async function POST(request: Request) {
  const headerSecret = pickFinanceWorkerSecretHeader(request.headers);
  let authorised = financeWorkerSecretMatches(headerSecret);

  if (!authorised) {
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
      {
        unauth: "Sign in required",
        forbid: "Owner or worker secret required",
      }
    );
    if (denied) return denied;
    authorised = true;
  }

  let maxAgeHours = 24;
  const rawBody = await request.text();
  if (rawBody.trim()) {
    let parsed: { maxAgeHours?: unknown };
    try {
      parsed = JSON.parse(rawBody) as { maxAgeHours?: unknown };
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (
      parsed.maxAgeHours !== undefined &&
      (typeof parsed.maxAgeHours !== "number" ||
        !Number.isInteger(parsed.maxAgeHours) ||
        parsed.maxAgeHours < 1 ||
        parsed.maxAgeHours > 720)
    ) {
      return NextResponse.json(
        { error: "maxAgeHours must be an integer from 1 to 720" },
        { status: 400 }
      );
    }
    if (parsed.maxAgeHours !== undefined) maxAgeHours = parsed.maxAgeHours as number;
  }

  try {
    const wholesale = await recoverStaleWholesaleOrders(maxAgeHours);
    const directMember = await recoverStaleDirectMemberPurchaseOrders(maxAgeHours);
    return NextResponse.json({
      ok: true,
      maxAgeHours,
      ...wholesale,
      directMemberPurchases: directMember,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Recovery failed" },
      { status: 500 }
    );
  }
}
