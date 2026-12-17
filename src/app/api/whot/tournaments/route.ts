import { NextResponse } from "next/server";
import { readJson, respond, withWhot } from "@/lib/whot/http";
import { parseTournamentInput } from "@/lib/whot/route-input";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withWhot(request, {}, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    const status = q.get("status");
    const paid = q.get("paid");
    const tournaments = await rt.tournaments.list(user.userId, {
      status: status && ["registration", "live", "completed", "cancelled"].includes(status) ? (status as never) : undefined,
      paid: paid === "1" ? true : paid === "0" ? false : undefined,
    });
    return NextResponse.json({ ok: true, tournaments });
  });
}

export async function POST(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(await rt.tournaments.create(user.userId, parseTournamentInput(body)));
  });
}
