import { NextResponse } from "next/server";
import { readJson, respond, str, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** GET: my queue status (also the keep-alive poll). */
export async function GET(request: Request) {
  return withLudo(request, {}, async (rt, user) => respond(await rt.matchmaking.status(user.userId)));
}

/** POST { action: "join", rulesetId, playerCount } | { action: "cancel" } */
export async function POST(request: Request) {
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (body.action === "cancel") return respond(await rt.matchmaking.cancel(user.userId));
    if (body.action !== "join") return NextResponse.json({ ok: false, error: "Unknown queue action" }, { status: 400 });
    return respond(
      await rt.matchmaking.join(user.userId, {
        rulesetId: str(body.rulesetId) as "classic" | "naija",
        playerCount: Number(body.playerCount),
      })
    );
  });
}
