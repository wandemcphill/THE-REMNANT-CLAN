import { NextRequest, NextResponse } from "next/server";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import type { LeaderboardCategory } from "@/lib/boxing/ecosystem-types";
import { handleBoxingError } from "@/lib/boxing/runtime";

export const dynamic = "force-dynamic";

const ALLOWED_CATS: readonly LeaderboardCategory[] = [
  "pound_for_pound",
  "division",
  "most_wins",
  "most_kos",
  "ko_percentage",
  "best_streak",
  "most_championships",
  "most_title_defences",
];

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const catRaw = (searchParams.get("category") ?? "pound_for_pound") as LeaderboardCategory;
    const category = ALLOWED_CATS.includes(catRaw) ? catRaw : "pound_for_pound";
    const division = searchParams.get("division") ?? undefined;
    const entries = await getBoxingEcosystemService().getLeaderboards(category, division);
    return NextResponse.json({ ok: true, category, division: division ?? "All", entries });
  } catch (err) {
    return handleBoxingError(err);
  }
}
