import { NextResponse } from "next/server";
import { num, readJson, respond, str, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Queue status (polling doubles as the keep-alive) plus aggregate, identity-free lobby numbers. */
export async function GET(request: Request) {
  return withWhot(request, {}, async (rt, user) => {
    const [status, lobby] = await Promise.all([rt.matchmaking.status(user.userId), rt.matchmaking.lobby()]);
    return NextResponse.json({ ok: true, status, lobby: lobby.buckets });
  });
}

/** Join the exact-stake queue. The stake is held in escrow server-side; it is never mixed with another stake. */
export async function POST(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(
      await rt.matchmaking.enqueue(user.userId, {
        rulesetId: str(body.rulesetId) ?? "TRC_WHOT_STANDARD_V1",
        playerCount: num(body.playerCount) ?? 2,
        stake: num(body.stake) ?? 0,
        termsAccepted: body.termsAccepted === true,
      })
    );
  });
}

export async function DELETE(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => respond(await rt.matchmaking.cancel(user.userId)));
}
