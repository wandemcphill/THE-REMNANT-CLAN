import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

import { PcError } from "@/lib/penalty-clash/types";

export async function POST(request: Request, ctx: { params: Promise<{ tournamentId: string; action: string }> }) {
  const { tournamentId, action } = await ctx.params;
  return withMember(request, async ({ userId, svc }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    switch (action) {
      case "join":
        return svc.joinTournament(userId, { ...body, tournamentId });
      case "leave":
        await svc.leaveTournament(userId, tournamentId);
        return { ok: true };
      case "start":
        return { fixtures: await svc.startTournament(userId, tournamentId) };
      case "cancel":
        await svc.cancelTournament(userId, tournamentId);
        return { ok: true };
      default:
        throw new PcError("not_found", "Unknown tournament action.", 404);
    }
  });
}