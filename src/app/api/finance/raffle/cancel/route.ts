import { NextResponse } from "next/server";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createClient } from "@/lib/supabase/server";
import { cancelRaffleDraw } from "@/lib/finance/raffle-draw";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Owner-only cancel + refund for a raffle draw.
 * Uses the service-role client inside cancelRaffleDraw after session proof.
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

  const body = (await request.json().catch(() => null)) as { drawId?: string } | null;
  if (!body?.drawId) {
    return NextResponse.json({ error: "drawId required" }, { status: 400 });
  }

  try {
    const result = await cancelRaffleDraw(body.drawId);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cancel failed" },
      { status: 400 }
    );
  }
}
