import { NextResponse } from "next/server";
import { withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** GET: my statistics and my match history (most recent first). */
export async function GET(request: Request) {
  return withLudo(request, {}, async (rt, user) => {
    const url = new URL(request.url);
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit")) || 30));
    const [stats, history] = await Promise.all([rt.store.getStats(user.userId), rt.store.listHistory(user.userId, limit)]);
    return NextResponse.json({ ok: true, stats, history });
  });
}
