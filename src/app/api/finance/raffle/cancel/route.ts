import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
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
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isPlatformOwnerRole((me as Profile).role)) {
    return NextResponse.json({ error: "Owner only" }, { status: 403 });
  }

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
