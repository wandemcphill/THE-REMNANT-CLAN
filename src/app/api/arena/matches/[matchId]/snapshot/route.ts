import {
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> }
) {
  const { matchId } = await context.params;
  const handlers = createArenaHttpHandlers({
    service: getRuntimeArenaService(),
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.getSnapshot(request, matchId);
}
