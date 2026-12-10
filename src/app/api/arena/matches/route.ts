import { NextResponse } from "next/server";
import {
  createArenaHttpHandlers,
  getRuntimeArenaService,
  resolveNextRequestArenaAuth,
} from "@/lib/arena/http-handlers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        storageConfigured: false,
        matches: [],
        error: err instanceof Error ? err.message : "Arena storage is not configured",
      },
      { status: 503 }
    );
  }
  const handlers = createArenaHttpHandlers({
    service,
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.listMatches(request);
}

export async function POST(request: Request) {
  const handlers = createArenaHttpHandlers({
    service: getRuntimeArenaService(),
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.createMatch(request);
}
