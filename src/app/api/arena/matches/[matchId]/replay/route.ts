import {
  arenaStorageUnavailableResponse,
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import { arenaReadLimitResponse } from "@/lib/arena/read-rate-limit";
import { createServiceRoleClient } from "@/lib/automation-auth";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const limited = arenaReadLimitResponse(request);
  if (limited) return limited;
  const { matchId } = await context.params;
  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }
  const serviceRoleClient = createServiceRoleClient();
  const handlers = createArenaHttpHandlers({
    service,
    resolveAuth: () => resolveNextRequestArenaAuth(),
    resolveTournamentStillActive: async (tournamentId) => {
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
