import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request) {
  let body: { raffleId?: unknown };
  try { body = await request.json() as { raffleId?: unknown }; }
  catch { return NextResponse.json({ ok: false, error: "Invalid entry request." }, { status: 400 }); }

  const raffleId = typeof body.raffleId === "string" ? body.raffleId.trim() : "";
  if (!UUID.test(raffleId)) return NextResponse.json({ ok: false, error: "Invalid raffle." }, { status: 400 });

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ ok: false, error: "Sign in to enter this raffle." }, { status: 401 });

    const { data, error } = await supabase.rpc("trc_platform_sponsored_raffle_enter", { p_raffle_id: raffleId });
    if (error) {
      const message = error.message || "Raffle entry failed.";
      const status = error.code === "42501" ? 403 : /closed|not found/i.test(message) ? 409 : /insufficient|18 or older|already/i.test(message) ? 400 : 503;
      if (status === 503) console.error("[platform-raffle-entry]", { userId: user.id, raffleId, code: error.code, message });
      return NextResponse.json({ ok: false, code: error.code ?? "ENTRY_REJECTED", error: status === 503 ? "TRC could not confirm your entry. No entry fee was taken. Please retry." : message }, { status });
    }
    return NextResponse.json({ ok: true, entry: data });
  } catch (error) {
    console.error("[platform-raffle-entry] request failed", error);
    return NextResponse.json({ ok: false, error: "TRC could not reach the raffle entry service. No entry fee was taken." }, { status: 503 });
  }
}
