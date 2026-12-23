import { NextResponse } from "next/server";
import { readJson, respond, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Free WHOT computer ladder result. No wallet or coin ledger is touched. */
export async function POST(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const level = Number(body.level);
    const won = body.won;
    const matchId = typeof body.matchId === "string" ? body.matchId : "";
    return respond(await rt.profile.recordPracticeResult(user.userId, { level, won: won as boolean, matchId }));
  });
}
