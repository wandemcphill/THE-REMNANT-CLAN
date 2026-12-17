import { NextResponse } from "next/server";
import {
  loadDrawById,
  requireV1User,
  ticketCountForDraw,
  toV1DrawDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ drawId: string }> },
) {
  const { drawId } = await context.params;
  const { error, supabase, user } = await requireV1User();
  if (error) return error;

  try {
    const draw = await loadDrawById(supabase, drawId);
    if (!draw) {
      return NextResponse.json({ error: "Draw not found" }, { status: 404 });
    }
    const ticketQuantity = user
      ? await ticketCountForDraw(supabase, user.id, draw.id)
      : 0;
    return NextResponse.json(
      toV1DrawDto(draw, { nowMs: Date.now(), ticketQuantity }),
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load draw" },
      { status: 500 },
    );
  }
}
