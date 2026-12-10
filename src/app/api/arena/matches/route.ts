import { NextResponse } from "next/server";
import {
  arenaStorageUnavailableResponse,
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
    const response = arenaStorageUnavailableResponse(err);
    const body = await response.json();
    return NextResponse.json({ ...body, matches: [] }, { status: 503 });
  }
  const handlers = createArenaHttpHandlers({
    service,
    resolveAuth: () => resolveNextRequestArenaAuth(),
  });
  return handlers.listMatches(request);
}

export async function POST(request: Request) {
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
  return handlers.createMatch(request);
}
