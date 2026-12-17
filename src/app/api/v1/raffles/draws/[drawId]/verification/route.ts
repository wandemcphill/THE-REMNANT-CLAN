import { NextResponse } from "next/server";
import {
  loadDrawById,
  requireV1User,
  toV1VerificationDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ drawId: string }> },
) {
  const { drawId } = await context.params;
  const { error, supabase } = await requireV1User();
  if (error) return error;

  try {
    const draw = await loadDrawById(supabase, drawId);
    if (!draw) {
      return NextResponse.json({ error: "Draw not found" }, { status: 404 });
    }
    const dto = toV1VerificationDto(draw);
    const { count } = await supabase
      .from("trc_raffle_tickets")
      .select("id", { count: "exact", head: true })
      .eq("draw_id", drawId);
    return NextResponse.json({
      ...dto,
      eligibleTicketCount: count ?? 0,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Verification failed" },
      { status: 500 },
    );
  }
}
