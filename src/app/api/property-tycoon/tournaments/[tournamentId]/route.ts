import { NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { getRuntimeTournamentService, readLimited, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ tournamentId: string }> }) {
  const limited = readLimited(request);
  if (limited) return limited;
  const { tournamentId } = await context.params;
  const auth = await resolveNextRequestArenaAuth();
  return withService(async () => {
    const res = await getRuntimeTournamentService().view(auth.userId, tournamentId);
    return res.ok ? NextResponse.json(res) : respond(res);
  });
}
