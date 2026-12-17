import { NextResponse } from "next/server";
import { readJson, respond, strList, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

const ACTIONS = new Set(["invite", "respond", "withdraw", "ready", "launch", "cancel"]);

export async function POST(request: Request, context: { params: Promise<{ tournamentId: string; action: string }> }) {
  const { tournamentId, action } = await context.params;
  if (!ACTIONS.has(action)) return NextResponse.json({ ok: false, error: "Unknown tournament action" }, { status: 404 });
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const t = rt.tournaments;
    switch (action) {
      case "invite":
        return respond(await t.invite(user.userId, tournamentId, strList(body.identifiers)));
      case "respond":
        return respond(await t.respond(user.userId, tournamentId, body.accept !== false));
      case "withdraw":
        return respond(await t.withdraw(user.userId, tournamentId));
      case "ready":
        return respond(await t.ready(user.userId, tournamentId));
      case "launch":
        return respond(await t.launch(user.userId, tournamentId));
      default:
        return respond(await t.cancel(user.userId, tournamentId));
    }
  });
}
