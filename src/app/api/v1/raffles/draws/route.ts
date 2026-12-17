import { NextResponse } from "next/server";
import {
  loadMemberDraws,
  requireV1User,
  ticketCountForDraw,
  toV1DrawDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET() {
  const { error, supabase, user } = await requireV1User();
  if (error) return error;

  try {
    const draws = await loadMemberDraws(supabase, user?.id ?? null);
    const nowMs = Date.now();
    const payload = [];
    for (const draw of draws) {
      const ticketQuantity = user
        ? await ticketCountForDraw(supabase, user.id, draw.id)
        : 0;
      payload.push(toV1DrawDto(draw, { nowMs, ticketQuantity }));
    }
    return NextResponse.json({ draws: payload, isMock: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load draws" },
      { status: 500 },
    );
  }
}
