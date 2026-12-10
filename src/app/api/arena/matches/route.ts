import {
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const handlers = createArenaHttpHandlers({
    service: getRuntimeArenaService(),
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.createMatch(request);
}
