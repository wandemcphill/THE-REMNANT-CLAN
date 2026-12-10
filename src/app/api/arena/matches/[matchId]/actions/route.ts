import {
  arenaStorageUnavailableResponse,
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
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
  return handlers.dispatchAction(request, matchId);
}
