import {
  arenaStorageUnavailableResponse,
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";
import { arenaReadLimitResponse } from "@/lib/arena/read-rate-limit";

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
  const handlers = createArenaHttpHandlers({
    service,
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.getSnapshot(request, matchId);
}
