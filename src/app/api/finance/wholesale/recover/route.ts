import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { recoverStaleWholesaleOrders } from "@/lib/finance/wholesale";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

function workerSecretMatches(provided: string | null): boolean {
  const expected = process.env.TRC_FINANCE_WORKER_SECRET || process.env.DISPATCH_SECRET || "";
  if (!expected || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Releases stale unpaid wholesale TRC Coin checkout orders and expired inventory reservations.
 * Authorised for platform owner sessions or TRC_FINANCE_WORKER_SECRET callers.
 */
export async function POST(request: Request) {
  const bearer = request.headers.get("authorization");
  const headerSecret =
    request.headers.get("x-trc-worker-secret") ||
    (bearer?.startsWith("Bearer ") ? bearer.slice(7).trim() : null);

  let authorised = workerSecretMatches(headerSecret);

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
    if (parsed.maxAgeHours !== undefined) {
      if (
        typeof parsed.maxAgeHours !== "number" ||
        !Number.isInteger(parsed.maxAgeHours) ||
        parsed.maxAgeHours < 1 ||
        parsed.maxAgeHours > 720
      ) {
        return NextResponse.json(
          { error: "maxAgeHours must be an integer from 1 to 720" },
          { status: 400 }
        );
      }
      maxAgeHours = parsed.maxAgeHours;
    }
  }

  try {
    const result = await recoverStaleWholesaleOrders(maxAgeHours);
    return NextResponse.json({ ok: true, maxAgeHours, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Recovery failed" },
      { status: 500 }
    );
  }
}
