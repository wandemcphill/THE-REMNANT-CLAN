import {
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import { createServiceRoleClient } from "@/lib/automation-auth";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const { matchId } = await context.params;
  const serviceRoleClient = createServiceRoleClient();
  const handlers = createArenaHttpHandlers({
    service: getRuntimeArenaService(),
    resolveAuth: () => resolveNextRequestArenaAuth(),
    resolveTournamentStillActive: async (tournamentId) => {
      // Missing client, missing row, or DB error means "active" so spoiler fields stay hidden.
      if (!serviceRoleClient) return true;
      const { data, error } = await serviceRoleClient
        .from("trc_tournaments")
        .select("status")
        .eq("id", tournamentId)
        .maybeSingle();
      if (error || !data || typeof data.status !== "string") return true;
      return data.status !== "completed" && data.status !== "cancelled";
    },
  });
  return handlers.getReplay(request, matchId);
}
