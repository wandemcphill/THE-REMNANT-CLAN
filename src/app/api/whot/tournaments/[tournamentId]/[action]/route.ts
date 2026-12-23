import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

const ACTIONS = new Set(["register", "withdraw", "cancel", "launch"]);

export async function POST(request: Request, context: { params: Promise<{ tournamentId: string; action: string }> }) {
  const { tournamentId, action } = await context.params;
  if (!ACTIONS.has(action)) return NextResponse.json({ ok: false, error: "Unknown tournament action" }, { status: 404 });
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    switch (action) {
      case "register":
        return respond(await rt.tournaments.register(tournamentId, user.userId, { code: str(body.code), termsAccepted: body.termsAccepted === true }));
      case "withdraw":
        return respond(await rt.tournaments.withdraw(tournamentId, user.userId));
      case "cancel":
        return respond(await rt.tournaments.cancel(tournamentId, user.userId, { staff: user.isStaff }));
      default:
        return respond(await rt.tournaments.launch(tournamentId, user.userId, { staff: user.isStaff }));
    }
  });
}
