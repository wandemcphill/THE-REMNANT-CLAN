import { NextResponse } from "next/server";
import {
  loadDrawById,
  loadResultsForDraw,
  requireV1User,
  toV1BroadcastOutcomeDto,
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
    const winners = await loadResultsForDraw(supabase, drawId);
    return NextResponse.json(toV1BroadcastOutcomeDto(draw, winners));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Outcome failed" },
      { status: 500 },
    );
  }
}
