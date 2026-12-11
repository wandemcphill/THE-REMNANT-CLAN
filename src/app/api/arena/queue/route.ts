import { createArenaQueueHandlers } from "@/lib/arena/queue-http";

export const runtime = "nodejs";

const handlers = createArenaQueueHandlers();

export const GET = handlers.GET;
export const POST = handlers.POST;
export const DELETE = handlers.DELETE;
