import { NextResponse } from "next/server";
import {
  loadDrawById,
  loadMemberDraws,
  loadResultsForDraw,
  requireV1User,
  toV1BroadcastOutcomeDto,
} from "@/lib/finance/raffle-v1-server";

export const runtime = "nodejs";

export async function GET() {
  const { error, supabase, user } = await requireV1User();
  if (error) return error;

  try {
    const draws = await loadMemberDraws(supabase, user?.id ?? null);
    const settled = draws.filter(
      (d) => d.status === "settled" || d.status === "drawn",
    );
    const results = [];
    for (const draw of settled.slice(0, 20)) {
      const winners = await loadResultsForDraw(supabase, draw.id);
      const full = (await loadDrawById(supabase, draw.id)) ?? draw;
      results.push(toV1BroadcastOutcomeDto(full, winners));
    }
    return NextResponse.json({ results, isMock: false });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Results failed" },
      { status: 500 },
    );
  }
}
