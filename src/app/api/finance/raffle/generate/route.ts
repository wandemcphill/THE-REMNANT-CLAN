import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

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

  let fromDate: string | null = null;
  let days = 14;
  const text = await request.text();
  if (text.trim()) {
    let body: { fromDate?: string; days?: number };
    try {
      body = JSON.parse(text) as { fromDate?: string; days?: number };
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (body.fromDate) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.fromDate)) {
        return NextResponse.json({ error: "fromDate must be YYYY-MM-DD" }, { status: 400 });
      }
      fromDate = body.fromDate;
    }
    if (body.days !== undefined) {
      if (!Number.isInteger(body.days) || body.days < 1 || body.days > 60) {
        return NextResponse.json(
          { error: "days must be an integer from 1 to 60" },
          { status: 400 }
        );
      }
      days = body.days;
    }
  }

  const { data, error } = await service.rpc("trc_raffle_generate_weekly_instances", {
    p_from_date: fromDate,
    p_days: days,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data });
}
