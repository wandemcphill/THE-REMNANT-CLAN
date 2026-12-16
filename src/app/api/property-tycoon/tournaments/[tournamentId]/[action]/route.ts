import { NextResponse } from "next/server";
import { getRuntimeTournamentService, requireUser, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ tournamentId: string; action: string }> }) {
  const { tournamentId, action } = await context.params;
  if (action !== "register" && action !== "start") {
    return NextResponse.json({ ok: false, error: "Unknown tournament action" }, { status: 404 });
  }
  const user = await requireUser();
  if (user instanceof Response) return user;
  return withService(async () => {
    const svc = getRuntimeTournamentService();
    return action === "register"
      ? respond(await svc.register(user.userId, tournamentId))
      : respond(await svc.start(user.userId, user.isStaff, tournamentId));
  });
}