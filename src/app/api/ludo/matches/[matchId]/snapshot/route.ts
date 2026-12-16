import { NextResponse } from "next/server";
import { withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** Authoritative match view for a seated player (or staff / tournament member read-only). Never contains the dice seed while live. */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withLudo(request, {}, async (rt, user) => {
    let res = await rt.matches.snapshot(matchId, user.userId, user.isStaff);
    // A stalled opponent must not wait for the next cron tick: settle an expired turn timer on read (idempotent).
    if (res.ok && res.snapshot.status === "live" && res.snapshot.turnDeadlineAtMs !== null && res.snapshot.serverTimeMs >= res.snapshot.turnDeadlineAtMs) {
      if ((await rt.matches.settleDueMatch(matchId).catch(() => null)) !== null) {
        res = await rt.matches.snapshot(matchId, user.userId, user.isStaff);
      }
    }
    if (!res.ok) return NextResponse.json({ ok: false, code: res.code, error: res.message }, { status: res.status });
    const userIds = res.snapshot.players.map((p) => p.userId).filter((x): x is string => Boolean(x));
    const loadouts = await rt.themes.equippedFor(userIds);
    const themes = await rt.store.listThemes(true);
    const used = new Set(Object.values(loadouts).flatMap((s) => Object.values(s)));
    const sinceRaw = new URL(request.url).searchParams.get("sinceSeq");
    const since = sinceRaw === null || sinceRaw === "" ? null : Number(sinceRaw);
    const replay = await rt.matches.eventsSince(matchId, since, res.snapshot.state.actionSeq);
    return NextResponse.json({
      ok: true,
      snapshot: res.snapshot,
      events: replay.events,
      resync: replay.resync,
      loadouts,
      // Only palettes for themes actually in use at this table.
      themes: themes.filter((t) => used.has(t.id)).map((t) => ({ id: t.id, name: t.name, kind: t.kind, palette: t.palette })),
    });
  });
}
