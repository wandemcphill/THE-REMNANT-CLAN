import { NextResponse } from "next/server";
import { publicIdentitiesOf, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Per-viewer projection: seated players get their own hand; everyone else gets the spectator-safe view. */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, {}, async (rt, user) => {
    const code = new URL(request.url).searchParams.get("code") ?? undefined;
    const result = await rt.matches.snapshot(matchId, user.userId, { code });
    if (!result.ok) return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
    const identities = await publicIdentitiesOf(result.snapshot.match.players.map((player) => player.userId));
    const byId = new Map(identities.map((identity) => [identity.userId, identity]));
    const snapshot = {
      ...result.snapshot,
      match: {
        ...result.snapshot.match,
        players: result.snapshot.match.players.map((player) => {
          const identity = byId.get(player.userId);
          return {
            ...player,
            username: identity?.username ?? null,
            profilePhotoUrl: identity?.profilePhotoUrl ?? null,
          };
        }),
      },
    };
    return NextResponse.json({ ok: true, snapshot });
  });
}
